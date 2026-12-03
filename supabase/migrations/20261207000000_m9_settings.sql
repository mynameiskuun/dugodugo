-- M9-1 마이페이지 설정 (PRD 7.14 SET-02, 12장 "기기 시간대 변경", 7.1 AUTH-04)
--   1) SET-02 알림 종류별 켜기·끄기: profiles.notify_reminders / notify_note_activity / notify_input_guide
--      꺼도 발송 기록·노트 묶음 상태는 그대로 진행한다 — 푸시만 Edge Function(dispatch_notifications)이 건너뛴다.
--      (알림 탭 "받은 알림"에는 남고, 다시 켰을 때 밀린 노트 활동을 한꺼번에 보내지 않는다)
--   2) 시간대 변경: profiles.timezone은 실제 시간대 이름만, 바뀌면 그 사용자의 예정 알림을 새 시간대로 다시 계산 (트리거)
--   3) AUTH-04 계정 삭제 준비 (Edge Function delete_account가 service_role로 부른다):
--      소유한 공유 노트는 가장 먼저 참여한 다른 멤버에게 넘기고, 멤버가 없으면 삭제. 남의 노트에 담은 항목도 삭제,
--      그 사람이 만든 초대 링크는 무효
-- 결정(2026-12-02): 내보내기(SET-01)는 하지 않음. 입력 안내 토글은 칸만(웹에서는 숨김 — 웹에는 입력 안내 알림이 없음).
--   탈퇴 시 남의 노트에 담은 항목·댓글·좋아요도 모두 삭제.

-- ─────────────────────────────────────────────────────────────
-- 1) SET-02
-- ─────────────────────────────────────────────────────────────
alter table public.profiles
  add column notify_reminders boolean not null default true,      -- 게시물 알림(REM) 푸시
  add column notify_note_activity boolean not null default true,  -- 공유 노트 활동(NOTE-10) 푸시
  add column notify_input_guide boolean not null default true;    -- 입력 안내(SHARE-05, 네이티브 전용)

-- ─────────────────────────────────────────────────────────────
-- 2) 시간대 (PRD 11장 "알림 계산은 profiles.timezone 기준", 12장 "기기 시간대 변경")
-- ─────────────────────────────────────────────────────────────
-- 사용자 예정 알림을 새 시간대로 다시 계산. 날짜 기준 = (날짜 − 시점) 09:00 새 시간대,
-- 반복 = 기준일은 그대로(없으면 옛 시간대의 만든 날), 지금 이후 첫 회차를 새 시간대 09:00으로.
-- 날짜 기준이 새 시간대로는 이미 지난 시각이 되면 그대로 두어 다음 실행(1분 안)에 보낸다.
create or replace function public.recalc_reminders(p_user uuid, p_old_tz text, p_new_tz text, p_at timestamptz)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int;
begin
  update public.reminders r
  set anchor_date = case when r.type = 'repeat' then coalesce(r.anchor_date, (r.created_at at time zone p_old_tz)::date) else r.anchor_date end,
      next_fire_at = case
        when r.type = 'date' then public.reminder_local_9am(r.target_date - r.lead_days, p_new_tz)
        else public.reminder_next_repeat(coalesce(r.anchor_date, (r.created_at at time zone p_old_tz)::date), r.every_days, p_new_tz, p_at)
      end
  where r.user_id = p_user and r.enabled and not r.fired;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- 시간대 이름 확인 (잘못된 값이 들어가면 발송 시각 계산이 실패한다)
create or replace function public.profiles_timezone_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = new.timezone) then
    raise exception 'TIMEZONE_INVALID: 알 수 없는 시간대예요' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger profiles_timezone_check before insert or update of timezone on public.profiles
for each row execute function public.profiles_timezone_check();

create or replace function public.profiles_timezone_recalc()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.timezone is distinct from old.timezone then
    perform public.recalc_reminders(new.id, old.timezone, new.timezone, now());
  end if;
  return new;
end;
$$;
create trigger profiles_timezone_recalc after update of timezone on public.profiles
for each row execute function public.profiles_timezone_recalc();

-- ─────────────────────────────────────────────────────────────
-- 3) AUTH-04 계정 삭제 준비 (서버 전용)
-- 이 함수 뒤에 Edge Function이 Storage 파일을 지우고 auth 사용자를 지우면 profiles부터 연쇄 삭제된다.
-- (notes.owner_id·note_items.added_by는 연쇄 삭제가 없어, 이 정리 없이 지우면 실패한다 — M6에서 찾은 결함)
-- 여러 번 불러도 같은 결과(이미 정리됐으면 0건)
-- ─────────────────────────────────────────────────────────────
create or replace function public.prepare_account_deletion(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note record;
  v_next uuid;
  v_transferred int := 0;
  v_deleted int := 0;
  v_items int := 0;
begin
  for v_note in select n.id from public.notes n where n.owner_id = p_user order by n.created_at for update loop
    -- 가장 먼저 참여한 다른 멤버 (같은 시각이면 user_id 순으로 고정)
    select m.user_id into v_next from public.note_members m
    where m.note_id = v_note.id and m.user_id <> p_user
    order by m.joined_at, m.user_id
    limit 1
    for update;
    if v_next is null then
      delete from public.notes n where n.id = v_note.id;
      v_deleted := v_deleted + 1;
    else
      -- 소유자는 한 명(note_members_one_owner_idx) → 떠나는 소유자 행을 먼저 지우고 올린다
      delete from public.note_members m where m.note_id = v_note.id and m.user_id = p_user;
      update public.note_members m set role = 'owner' where m.note_id = v_note.id and m.user_id = v_next;
      update public.notes n set owner_id = v_next where n.id = v_note.id;
      v_transferred := v_transferred + 1;
    end if;
  end loop;

  -- 결정: 남의 노트에 담은 항목도 삭제 (댓글·좋아요·멤버십은 프로필 삭제로 연쇄 삭제)
  delete from public.note_items i where i.added_by = p_user;
  get diagnostics v_items = row_count;

  -- 떠나는 사람이 만든 초대 링크는 무효로 (넘겨받은 노트에 남아 있으면 새 소유자가 모르는 링크로 계속 들어올 수 있다.
  -- created_by는 on delete set null이라 행은 남는다). 노트 메모는 함께 쓴 내용이라 남기고, 마지막 수정자만 비워진다(set null)
  update public.note_invites v set revoked = true where v.created_by = p_user and not v.revoked;

  return jsonb_build_object('transferred_notes', v_transferred, 'deleted_notes', v_deleted, 'removed_note_items', v_items);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 권한
-- ─────────────────────────────────────────────────────────────
revoke all on function public.recalc_reminders(uuid, text, text, timestamptz), public.prepare_account_deletion(uuid)
  from public, anon, authenticated;
grant execute on function public.recalc_reminders(uuid, text, text, timestamptz), public.prepare_account_deletion(uuid) to service_role;
-- 트리거 전용 함수는 API로 호출할 수 없게 (008_table_grants 테스트가 함께 검사)
revoke all on function public.profiles_timezone_check(), public.profiles_timezone_recalc() from public, anon, authenticated, service_role;
