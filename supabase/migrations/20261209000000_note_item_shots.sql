-- 공유 노트 스크린샷 (2026-12-03 사용자 결정: PRD 15장 이슈 4 "노트 항목에 스크린샷을 함께 공유" → 허용)
-- RULE-06 변경: 스크린샷은 본인 버킷(shots) 외에, 노트에 담을 때 노트 전용 비공개 버킷(note-shots)으로 **복사**되고
--               그 노트 멤버만 볼 수 있다. 보관함 원본을 지워도 노트의 복사본은 남는다(담은 시점의 공유물).
-- NOTE-05 변경: (2) 보관함에서 담기 = 스크린샷도 복사, (3) 직접 추가 = 스크린샷 선택 가능. 항목당 최대 10장(SHOT-01과 같음).
--
-- 경로: note-shots/{note_id}/{note_item_id}/{shot_id}.jpg — 첫 폴더(노트)로 멤버 여부, 둘째 폴더(항목)로 올린 사람을 확인한다.
-- 스크린샷은 항목을 담은 사람만, 담을 때 붙인다(나중에 다른 멤버가 끼워 넣지 않음). 지우기는 항목 빼기·노트 삭제와 함께.

create table public.note_item_shots (
  id uuid primary key default gen_random_uuid(),
  note_item_id uuid not null references public.note_items on delete cascade,
  note_id uuid not null references public.notes on delete cascade,
  storage_path text not null unique,
  sort_order int not null default 0,
  added_by uuid not null default auth.uid() references public.profiles on delete cascade,
  created_at timestamptz not null default now()
);
create index note_item_shots_item_idx on public.note_item_shots (note_item_id, sort_order, created_at);
create index note_item_shots_note_idx on public.note_item_shots (note_id);

-- ── 장수 제한 + 경로·노트 일치 검사
-- note_items는 수정 권한이 없어 행 잠금(for update/share)을 못 건다 → 항목별 advisory lock으로 동시 추가 직렬화(note_items_limit과 같은 방식)
create or replace function public.note_item_shots_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_note uuid;
begin
  select i.note_id into v_note from public.note_items i where i.id = new.note_item_id;
  if v_note is null then
    return new; -- 보이지 않는 항목: RLS(42501)·외래 키가 거부하게 둔다
  end if;
  if new.note_id is distinct from v_note then
    raise exception 'NOTE_SHOT_NOTE_MISMATCH: note_id must be the note of note_item_id' using errcode = 'check_violation';
  end if;
  if new.storage_path is distinct from v_note::text || '/' || new.note_item_id::text || '/' || new.id::text || '.jpg' then
    raise exception 'NOTE_SHOT_PATH_MISMATCH: storage_path must be {note_id}/{note_item_id}/{shot_id}.jpg' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('note_item_shots:' || new.note_item_id::text, 0));
  if (select count(*) from public.note_item_shots s where s.note_item_id = new.note_item_id) >= 10 then
    raise exception 'NOTE_SHOT_LIMIT: 항목당 스크린샷은 10장까지' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger note_item_shots_guard before insert on public.note_item_shots
for each row execute function public.note_item_shots_guard();
revoke all on function public.note_item_shots_guard() from public, anon, authenticated, service_role;

-- 실시간: 스크린샷이 붙으면 그 항목의 updated_at을 갱신 → 다른 멤버는 "항목 UPDATE"로 받아 다시 읽는다(좋아요·댓글과 같은 방식, m7)
-- 항목 행(INSERT)이 먼저 알려지고 스크린샷은 뒤에 붙으므로, 이게 없으면 다른 멤버 화면에 스크린샷이 늦게 보인다
create trigger note_item_shots_touch after insert on public.note_item_shots
for each row execute function public.note_items_touch();

-- ── RLS: 노트 멤버만 조회, 항목을 담은 본인만 추가. 수정·개별 삭제 없음(항목 빼기·노트 삭제로 연쇄 삭제)
alter table public.note_item_shots enable row level security;
create policy note_item_shots_select on public.note_item_shots for select to authenticated
  using (public.is_note_member(note_id));
create policy note_item_shots_insert on public.note_item_shots for insert to authenticated
  with check (
    added_by = (select auth.uid())
    and public.is_note_member(note_id)
    and exists (select 1 from public.note_items i where i.id = note_item_id and i.added_by = (select auth.uid()))
  );

-- 새 테이블은 자동 권한이 없다 (Supabase 새 기본값, 008_table_grants)
revoke all on public.note_item_shots from anon, authenticated;
grant select, insert on public.note_item_shots to authenticated;
grant select, insert, update, delete on public.note_item_shots to service_role;

-- ── Storage: note-shots 버킷 (비공개, JPEG·3MB — shots와 같은 제한)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('note-shots', 'note-shots', false, 3145728, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 경로 → 권한 판정. p_adder: 올리기는 그 항목을 담은 본인만, 보기·지우기는 노트 멤버 누구나(항목 빼기는 모든 멤버, NOTE-07)
-- 폴더 이름이 uuid가 아니면 거부(캐스트 오류로 요청이 500이 되지 않게)
create or replace function public.note_shot_path_allowed(p_name text, p_adder boolean)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  v_parts text[] := storage.foldername(p_name);
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if coalesce(array_length(v_parts, 1), 0) <> 2 or v_parts[1] !~ v_uuid or v_parts[2] !~ v_uuid then
    return false;
  end if;
  if not public.is_note_member(v_parts[1]::uuid) then
    return false;
  end if;
  return not p_adder or exists (
    select 1 from public.note_items i
    where i.id = v_parts[2]::uuid and i.note_id = v_parts[1]::uuid and i.added_by = (select auth.uid())
  );
end;
$$;
revoke all on function public.note_shot_path_allowed(text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.note_shot_path_allowed(text, boolean) to authenticated;

create policy note_shots_member_select on storage.objects for select to authenticated
  using (bucket_id = 'note-shots' and public.note_shot_path_allowed(name, false));
create policy note_shots_adder_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'note-shots' and public.note_shot_path_allowed(name, true));
create policy note_shots_member_delete on storage.objects for delete to authenticated
  using (bucket_id = 'note-shots' and public.note_shot_path_allowed(name, false));

-- ── 계정 삭제(AUTH-04): 지워질 노트 스크린샷 경로도 돌려준다 → delete_account가 note-shots에서 지움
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
  v_paths text[];
begin
  -- 지워질 노트 스크린샷 파일 경로 (행은 아래 삭제로 연쇄 삭제되지만 Storage 파일은 SQL로 지울 수 없다 → Edge Function이 지움)
  -- 대상: 이 사람이 담은 항목의 스크린샷 + 다른 멤버가 없어 통째로 지워질 노트의 스크린샷
  select coalesce(array_agg(s.storage_path order by s.storage_path), '{}') into v_paths
  from public.note_item_shots s
  join public.note_items i on i.id = s.note_item_id
  join public.notes n on n.id = s.note_id
  where i.added_by = p_user
     or (n.owner_id = p_user and not exists (select 1 from public.note_members m where m.note_id = n.id and m.user_id <> p_user));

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

  return jsonb_build_object('transferred_notes', v_transferred, 'deleted_notes', v_deleted, 'removed_note_items', v_items,
    'note_shot_paths', to_jsonb(v_paths));
end;
$$;
