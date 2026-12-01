-- M7 공유 노트 (PRD 7.12 NOTE-01~12, 9장 API). 테이블·기본 RLS는 M1(20261130000000)에 있다. 여기서 더하는 것:
--   1) 제한: 노트당 멤버 20명·항목 300개 (NOTE-12), 노트 메모 2,000자(M7 결정)
--   2) 활동 기록 트리거 (NOTE-08): 참여·나가기(내보내기 포함)·항목 추가·빼기·좋아요·댓글. 생성은 M1 트리거, 초대·메모 수정은 RPC
--   3) RPC: create_invite / invite_info / accept_invite (NOTE-02), update_note_memo (NOTE-04 last-write-wins + 충돌 알림),
--      transfer_ownership (NOTE-11), my_notes (NOTE-09 목록 카드)
--   4) 실시간(NOTE-06): Realtime 발행에 노트 테이블 추가 — 구독도 RLS를 따른다
-- 활동 푸시(NOTE-10)는 웹 푸시 인프라와 함께 M8 (2026-12-01 결정). 노트별 알림 끄기 칸(note_members.push_enabled)은 M1에 있다.

-- ─────────────────────────────────────────────────────────────
-- 1) 제한
-- ─────────────────────────────────────────────────────────────
alter table public.notes add constraint notes_memo_length check (char_length(memo) <= 2000);
-- 노트 항목 링크는 http(s)만 — 다른 멤버가 API로 넣은 javascript: 등을 누군가 열지 않게 (리뷰에서 찾은 결함)
alter table public.note_items add constraint note_items_url_http check (url is null or url ~* '^https?://');
-- 활동 시각은 실제 시각으로 — 한 트랜잭션에서 여러 활동이 나도(예: 항목 추가 직후 좋아요) 순서가 남게 (now()는 트랜잭션 시작 시각)
alter table public.note_activities alter column created_at set default clock_timestamp();

create or replace function public.note_members_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 같은 노트의 동시 참여를 한 줄로 세운다 (두 명이 동시에 21번째가 되지 않게)
  perform pg_advisory_xact_lock(hashtextextended('note_members:' || new.note_id::text, 0));
  if (select count(*) from public.note_members m where m.note_id = new.note_id) >= 20 then
    raise exception 'NOTE_FULL: 노트 멤버는 20명까지예요' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger note_members_limit before insert on public.note_members
for each row execute function public.note_members_limit();

create or replace function public.note_items_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('note_items:' || new.note_id::text, 0));
  if (select count(*) from public.note_items i where i.note_id = new.note_id) >= 300 then
    raise exception 'NOTE_ITEMS_FULL: 노트 항목은 300개까지예요' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger note_items_limit before insert on public.note_items
for each row execute function public.note_items_limit();

-- ─────────────────────────────────────────────────────────────
-- 2) 활동 기록 (NOTE-08). 기록은 앱이 아니라 DB가 남긴다 — 어느 경로로 바뀌어도 빠지지 않게.
-- 노트 삭제·계정 삭제로 연쇄 삭제될 때는 기록하지 않는다(노트가 없거나 행위자가 없음).
-- ─────────────────────────────────────────────────────────────
create or replace function public.note_activity_log(p_note_id uuid, p_actor uuid, p_type text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_actor is null
     or not exists (select 1 from public.notes n where n.id = p_note_id)
     or not exists (select 1 from public.profiles p where p.id = p_actor) then
    return;
  end if;
  insert into public.note_activities (note_id, actor_id, type, payload) values (p_note_id, p_actor, p_type, p_payload);
end;
$$;

create or replace function public.note_members_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.role <> 'owner' then -- 소유자 등록은 노트 생성('created')으로 기록된다
      perform public.note_activity_log(new.note_id, new.user_id, 'joined', null);
    end if;
    return new;
  end if;
  -- 나가기: 본인이면 그대로, 소유자가 내보냈으면 내보낸 사람이 행위자 (payload에 나간 사람)
  if (select auth.uid()) is null or (select auth.uid()) = old.user_id then
    perform public.note_activity_log(old.note_id, old.user_id, 'left', null);
  else
    perform public.note_activity_log(old.note_id, (select auth.uid()), 'left', jsonb_build_object('removed_user_id', old.user_id));
    -- 내보낸 사람이 남아 있는 링크(단톡방 등)로 바로 돌아오지 못하게, 이 노트의 유효한 초대 링크를 모두 무효로 한다
    -- (소유자가 새 링크를 만들어 남은 사람에게 다시 공유. 리뷰에서 찾은 결함)
    update public.note_invites i set revoked = true where i.note_id = old.note_id and not i.revoked;
  end if;
  return old;
end;
$$;
create trigger note_members_activity after insert or delete on public.note_members
for each row execute function public.note_members_activity();

create or replace function public.note_items_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.note_activity_log(new.note_id, new.added_by, 'item_added', jsonb_build_object('note_item_id', new.id, 'title', new.title));
    return new;
  end if;
  perform public.note_activity_log(old.note_id, (select auth.uid()), 'item_removed', jsonb_build_object('title', old.title));
  return old;
end;
$$;
create trigger note_items_activity after insert or delete on public.note_items
for each row execute function public.note_items_activity();

create or replace function public.note_likes_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.note_activity_log(
    (select i.note_id from public.note_items i where i.id = new.note_item_id), new.user_id, 'liked',
    jsonb_build_object('note_item_id', new.note_item_id, 'title', (select i.title from public.note_items i where i.id = new.note_item_id)));
  return new;
end;
$$;
create trigger note_likes_activity after insert on public.note_item_likes
for each row execute function public.note_likes_activity();

create or replace function public.note_comments_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.note_activity_log(
    (select i.note_id from public.note_items i where i.id = new.note_item_id), new.user_id, 'commented',
    jsonb_build_object('note_item_id', new.note_item_id, 'title', (select i.title from public.note_items i where i.id = new.note_item_id),
                       'body', left(new.body, 50)));
  return new;
end;
$$;
create trigger note_comments_activity after insert on public.note_comments
for each row execute function public.note_comments_activity();

-- 좋아요·댓글이 바뀌면 그 항목의 updated_at을 갱신 → 실시간 구독자는 "이 노트의 항목 UPDATE"로 받는다.
-- (좋아요·댓글 표를 직접 발행하면 DELETE 이벤트가 RLS 없이 모든 구독자에게 가고, 노트별로 거를 수도 없다)
create or replace function public.note_items_touch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item uuid;
begin
  if tg_op = 'DELETE' then v_item := old.note_item_id; else v_item := new.note_item_id; end if;
  update public.note_items i set updated_at = clock_timestamp() where i.id = v_item;
  return null;
end;
$$;
create trigger note_likes_touch after insert or delete on public.note_item_likes
for each row execute function public.note_items_touch();
create trigger note_comments_touch after insert or delete on public.note_comments
for each row execute function public.note_items_touch();

revoke all on function public.note_members_limit(), public.note_items_limit(), public.note_items_touch(),
  public.note_activity_log(uuid, uuid, text, jsonb), public.note_members_activity(), public.note_items_activity(),
  public.note_likes_activity(), public.note_comments_activity()
  from public, anon, authenticated, service_role;

-- ─────────────────────────────────────────────────────────────
-- 3) RPC
-- ─────────────────────────────────────────────────────────────

-- NOTE-02 초대 링크 생성: 소유자만. 유효기간 7일, 다시 만들면 이전 링크 무효
create or replace function public.create_invite(note_id uuid)
returns table (token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := encode(extensions.gen_random_bytes(18), 'hex');
  v_expires timestamptz := now() + interval '7 days';
begin
  if not public.is_note_owner(create_invite.note_id) then
    raise exception 'NOTE_NOT_OWNER: 소유자만 초대할 수 있어요' using errcode = 'insufficient_privilege';
  end if;
  update public.note_invites i set revoked = true where i.note_id = create_invite.note_id and not i.revoked;
  insert into public.note_invites (note_id, token, created_by, expires_at)
  values (create_invite.note_id, v_token, (select auth.uid()), v_expires);
  perform public.note_activity_log(create_invite.note_id, (select auth.uid()), 'invited', null);
  return query select v_token, v_expires;
end;
$$;

-- 초대 상태 (수락 전 화면에 노트 이름·초대한 사람을 보여 준다). 링크를 가진 로그인 사용자만
create or replace function public.invite_info(token text)
returns table (status text, note_id uuid, note_title text, owner_name text, member_count int)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.note_invites;
  n public.notes;
begin
  if (select auth.uid()) is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'insufficient_privilege';
  end if;
  select * into v from public.note_invites i where i.token = invite_info.token;
  if not found then
    return query select 'not_found'::text, null::uuid, null::text, null::text, null::int;
    return;
  end if;
  select * into n from public.notes x where x.id = v.note_id and x.deleted_at is null;
  if not found then
    return query select 'not_found'::text, null::uuid, null::text, null::text, null::int;
    return;
  end if;
  return query select
    case
      when exists (select 1 from public.note_members m where m.note_id = n.id and m.user_id = (select auth.uid())) then 'member'
      when v.revoked then 'revoked'
      when v.expires_at <= now() then 'expired'
      when (select count(*) from public.note_members m where m.note_id = n.id) >= 20 then 'full'
      else 'ok'
    end,
    n.id, n.title,
    (select p.display_name from public.profiles p where p.id = n.owner_id),
    (select count(*)::int from public.note_members m where m.note_id = n.id);
end;
$$;

-- NOTE-02 수락: 링크를 연 사용자가 로그인하면 멤버로. 이미 멤버면 노트 id만 돌려준다
create or replace function public.accept_invite(token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.note_invites;
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'insufficient_privilege';
  end if;
  select * into v from public.note_invites i where i.token = accept_invite.token;
  if not found or not exists (select 1 from public.notes n where n.id = v.note_id and n.deleted_at is null) then
    raise exception 'INVITE_NOT_FOUND: 초대 링크를 찾을 수 없어요' using errcode = 'no_data_found';
  end if;
  if exists (select 1 from public.note_members m where m.note_id = v.note_id and m.user_id = v_uid) then
    return v.note_id;
  end if;
  if v.revoked then
    raise exception 'INVITE_REVOKED: 새 초대 링크가 만들어져 이 링크는 쓸 수 없어요' using errcode = 'check_violation';
  end if;
  if v.expires_at <= now() then
    raise exception 'INVITE_EXPIRED: 초대 링크 유효기간(7일)이 지났어요' using errcode = 'check_violation';
  end if;
  -- 20명이면 NOTE_FULL. 같은 사람이 동시에 두 번 눌러도(이미 멤버가 됨) 오류 없이 노트 id
  insert into public.note_members (note_id, user_id, role) values (v.note_id, v_uid, 'member')
  on conflict (note_id, user_id) do nothing;
  return v.note_id;
end;
$$;

-- NOTE-04 메모 공동 편집: 마지막 저장이 이긴다. base_updated_at(내가 편집을 시작할 때 본 수정 시각)보다
-- 나중에 다른 사람이 저장했으면 저장은 하되 conflict = true → 화면이 "OO님이 방금 수정했어요" + 최신 내용
create or replace function public.update_note_memo(note_id uuid, memo text, base_updated_at timestamptz)
returns table (saved_memo text, saved_by uuid, saved_by_name text, saved_at timestamptz, conflict boolean, previous_by_name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  n public.notes;
  v_uid uuid := (select auth.uid());
  v_conflict boolean;
  v_prev_name text;
begin
  if not public.is_note_member(update_note_memo.note_id) then
    raise exception 'NOTE_NOT_MEMBER' using errcode = 'insufficient_privilege';
  end if;
  select * into n from public.notes x where x.id = update_note_memo.note_id for update;
  v_conflict := n.memo_updated_at is not null
    and n.memo_updated_by is distinct from v_uid
    and (update_note_memo.base_updated_at is null or n.memo_updated_at > update_note_memo.base_updated_at);
  v_prev_name := (select p.display_name from public.profiles p where p.id = n.memo_updated_by);
  update public.notes x
  set memo = coalesce(update_note_memo.memo, ''), memo_updated_by = v_uid, memo_updated_at = clock_timestamp()
  where x.id = update_note_memo.note_id
  returning * into n;
  perform public.note_activity_log(n.id, v_uid, 'memo_updated', null);
  return query select n.memo, n.memo_updated_by,
    (select p.display_name from public.profiles p where p.id = v_uid), n.memo_updated_at, v_conflict,
    case when v_conflict then v_prev_name end;
end;
$$;

-- NOTE-11 소유권 이전: 소유자만, 받는 사람은 이 노트의 다른 멤버
create or replace function public.transfer_ownership(note_id uuid, new_owner_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not public.is_note_owner(transfer_ownership.note_id) then
    raise exception 'NOTE_NOT_OWNER: 소유자만 넘길 수 있어요' using errcode = 'insufficient_privilege';
  end if;
  -- 받는 사람 행을 잠근다: 확인과 변경 사이에 그 사람이 나가면 소유자 없는 노트가 생긴다(리뷰에서 찾은 경합)
  perform 1 from public.note_members m
  where m.note_id = transfer_ownership.note_id and m.user_id = transfer_ownership.new_owner_id
  for update;
  if not found or transfer_ownership.new_owner_id = v_uid then
    raise exception 'NOTE_NOT_MEMBER: 이 노트의 다른 멤버에게만 넘길 수 있어요' using errcode = 'check_violation';
  end if;
  -- 소유자는 한 명(note_members_one_owner_idx) → 먼저 내리고 올린다
  update public.note_members m set role = 'member' where m.note_id = transfer_ownership.note_id and m.user_id = v_uid;
  update public.note_members m set role = 'owner' where m.note_id = transfer_ownership.note_id and m.user_id = transfer_ownership.new_owner_id;
  update public.notes n set owner_id = transfer_ownership.new_owner_id where n.id = transfer_ownership.note_id;
end;
$$;

-- NOTE-09 노트 목록 카드: 이름, 멤버 아바타(먼저 들어온 5명), 멤버 수, 항목 수, 마지막 활동 한 줄. 마지막 활동이 최근인 순
create or replace function public.my_notes()
returns table (
  id uuid, title text, my_role text, member_count int, item_count int,
  members jsonb, last_activity jsonb, last_activity_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select n.id, n.title, me.role,
    (select count(*)::int from public.note_members m where m.note_id = n.id),
    (select count(*)::int from public.note_items i where i.note_id = n.id),
    (select coalesce(jsonb_agg(jsonb_build_object('user_id', p.id, 'display_name', p.display_name, 'avatar_color', p.avatar_color) order by m.joined_at), '[]'::jsonb)
       from (select * from public.note_members m2 where m2.note_id = n.id order by m2.joined_at limit 5) m
       join public.profiles p on p.id = m.user_id),
    (select jsonb_build_object('type', a.type, 'actor_name', p.display_name, 'payload', a.payload, 'created_at', a.created_at)
       from public.note_activities a left join public.profiles p on p.id = a.actor_id
       where a.note_id = n.id order by a.created_at desc, a.id desc limit 1),
    coalesce((select max(a.created_at) from public.note_activities a where a.note_id = n.id), n.created_at)
  from public.note_members me
  join public.notes n on n.id = me.note_id and n.deleted_at is null
  where me.user_id = (select auth.uid())
  order by 8 desc, n.id;
$$;

revoke all on function public.create_invite(uuid), public.invite_info(text), public.accept_invite(text),
  public.update_note_memo(uuid, text, timestamptz), public.transfer_ownership(uuid, uuid), public.my_notes()
  from public, anon, authenticated, service_role;
grant execute on function public.create_invite(uuid), public.invite_info(text), public.accept_invite(text),
  public.update_note_memo(uuid, text, timestamptz), public.transfer_ownership(uuid, uuid), public.my_notes()
  to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 4) 실시간 (NOTE-06 좋아요·댓글 2초 이내, 항목·메모·활동도). 구독자는 RLS로 볼 수 있는 행의 INSERT·UPDATE만 받는다.
-- 발행은 앱이 구독하는 표만: 노트(메모·이름 UPDATE)·노트 항목(좋아요·댓글로 건드린 UPDATE)·활동(INSERT).
-- 주의: DELETE 이벤트는 RLS 없이 기본 키만 모든 구독자에게 간다 → 기본 키(uuid) 외 정보가 없는 표만 발행한다.
-- ─────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notes, public.note_items, public.note_activities;
  end if;
end;
$$;
