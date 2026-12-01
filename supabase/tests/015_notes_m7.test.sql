-- M7 공유 노트 (PRD 7.12): NOTE-02 초대, NOTE-04 메모 공동 편집, NOTE-08 활동 기록, NOTE-09 목록 카드,
-- NOTE-11 나가기·내보내기·소유권 이전·삭제, NOTE-12 멤버 20명·항목 300개. 기본 권한표(NOTE-03)는 003·005가 검증한다.
begin;
create extension if not exists pgtap with schema extensions;
select plan(53);

-- 소유자 O, 멤버 M, 초대받을 사람 J, 외부인 X
insert into auth.users (id, email) values
  ('f0000000-0000-0000-0000-0000000000a1', 'note-o@test.local'),
  ('f0000000-0000-0000-0000-0000000000a2', 'note-m@test.local'),
  ('f0000000-0000-0000-0000-0000000000a3', 'note-j@test.local'),
  ('f0000000-0000-0000-0000-0000000000a4', 'note-x@test.local');
insert into public.profiles (id, display_name, avatar_color) values
  ('f0000000-0000-0000-0000-0000000000a1', '소유자', '#208AEF'),
  ('f0000000-0000-0000-0000-0000000000a2', '지수', '#E5484D'),
  ('f0000000-0000-0000-0000-0000000000a3', '민준', '#30A46C'),
  ('f0000000-0000-0000-0000-0000000000a4', '외부인', '#F76808');

set local role authenticated;
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

-- ── NOTE-01 생성 → 소유자 멤버 + 'created'
insert into public.notes (id, owner_id, title) values ('f1000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-0000000000a1', '제주 3박 4일');
select results_eq($$select type from public.note_activities where note_id = 'f1000000-0000-0000-0000-000000000001'$$,
  $$values ('created'::text)$$, 'NOTE-08: 노트 생성은 활동 created 하나 (소유자 등록은 joined로 따로 남기지 않음)');

-- ── NOTE-02 초대
select is((select count(*) from public.create_invite('f1000000-0000-0000-0000-000000000001')), 1::bigint, 'NOTE-02: 소유자는 초대 링크를 만든다');
select ok((select expires_at between now() + interval '7 days' - interval '1 minute' and now() + interval '7 days' + interval '1 minute'
           from public.note_invites where note_id = 'f1000000-0000-0000-0000-000000000001' and not revoked), 'NOTE-02: 유효기간 7일');
select token as old_token from public.note_invites where note_id = 'f1000000-0000-0000-0000-000000000001' and not revoked \gset
select token as new_token from public.create_invite('f1000000-0000-0000-0000-000000000001') \gset
select results_eq($$select count(*) filter (where not revoked), count(*) filter (where revoked) from public.note_invites where note_id = 'f1000000-0000-0000-0000-000000000001'$$,
  $$values (1::bigint, 1::bigint)$$, 'NOTE-02: 다시 만들면 이전 링크는 무효(유효한 링크는 하나)');
select ok(exists (select 1 from public.note_activities where note_id = 'f1000000-0000-0000-0000-000000000001' and type = 'invited'),
  'NOTE-08: 초대 활동 기록');

-- 멤버 M: 새 링크로 참여
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_like(format('select public.create_invite(%L)', 'f1000000-0000-0000-0000-000000000001'), '%NOTE_NOT_OWNER%',
  'NOTE-03: 멤버가 아닌(또는 멤버) 사용자는 초대 링크를 만들 수 없다');
select results_eq(format('select status, note_title, owner_name, member_count from public.invite_info(%L)', :'new_token'),
  $$values ('ok'::text, '제주 3박 4일'::text, '소유자'::text, 1)$$, 'NOTE-02: 수락 전 노트 이름·초대한 사람·인원');
select is((select status from public.invite_info(:'old_token')), 'revoked', 'NOTE-02: 이전 링크는 revoked');
select throws_like(format('select public.accept_invite(%L)', :'old_token'), '%INVITE_REVOKED%', 'NOTE-02: 이전 링크로는 참여할 수 없다');
select is(public.accept_invite(:'new_token'), 'f1000000-0000-0000-0000-000000000001'::uuid, 'NOTE-02: 링크로 참여하면 노트 id');
select is(public.accept_invite(:'new_token'), 'f1000000-0000-0000-0000-000000000001'::uuid, 'NOTE-02: 이미 멤버면 같은 노트 id (중복 참여 없음)');
select is((select count(*) from public.note_members where note_id = 'f1000000-0000-0000-0000-000000000001'), 2::bigint, 'NOTE-02: 멤버 2명');
select is((select status from public.invite_info(:'new_token')), 'member', 'NOTE-02: 이미 멤버면 member');
select throws_like(format('select public.create_invite(%L)', 'f1000000-0000-0000-0000-000000000001'), '%NOTE_NOT_OWNER%',
  'NOTE-03 권한표: 멤버(참여 후)도 초대 링크를 만들 수 없다');
select throws_like($$select public.accept_invite('없는토큰')$$, '%INVITE_NOT_FOUND%', 'NOTE-02: 없는 링크');
select is((select status from public.invite_info('없는토큰')), 'not_found', 'NOTE-02: 없는 링크는 not_found (노트 정보 없음)');

-- 만료된 링크
reset role;
update public.note_invites set expires_at = now() - interval '1 second' where token = :'new_token';
set local role authenticated;
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select is((select status from public.invite_info(:'new_token')), 'expired', 'NOTE-02 경계: 7일이 지난 링크는 expired');
select throws_like(format('select public.accept_invite(%L)', :'new_token'), '%INVITE_EXPIRED%', 'NOTE-02 경계: 만료된 링크로는 참여할 수 없다');

-- ── NOTE-04 메모 공동 편집
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select results_eq($$select saved_memo, conflict, saved_by_name from public.update_note_memo('f1000000-0000-0000-0000-000000000001', '렌터카 예약', null)$$,
  $$values ('렌터카 예약'::text, false, '소유자'::text)$$, 'NOTE-04: 처음 저장은 충돌 없음, 수정한 사람 표시');
select memo_updated_at as base from public.notes where id = 'f1000000-0000-0000-0000-000000000001' \gset
-- 지수가 같은 시점(base)에서 편집을 시작해 먼저 저장
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is((select conflict from public.update_note_memo('f1000000-0000-0000-0000-000000000001', '지수 수정', :'base')), false,
  'NOTE-04: 내가 본 이후 아무도 저장 안 했으면 충돌 없음');
-- 소유자도 base에서 편집하다 늦게 저장 → 저장은 되고(last-write-wins) 충돌 + "지수님이 방금 수정했어요"
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select results_eq(format($$select saved_memo, conflict, previous_by_name from public.update_note_memo('f1000000-0000-0000-0000-000000000001', '소유자 수정', %L)$$, :'base'),
  $$values ('소유자 수정'::text, true, '지수'::text)$$, 'NOTE-04: 그 사이 다른 멤버가 저장했으면 저장은 하고 충돌 알림(누가 수정했는지)');
select is((select memo from public.notes where id = 'f1000000-0000-0000-0000-000000000001'), '소유자 수정', 'NOTE-04: 마지막 저장이 이긴다');
select is((select conflict from public.update_note_memo('f1000000-0000-0000-0000-000000000001', '소유자 또 수정', null)), false,
  'NOTE-04: 마지막 수정자가 나면 충돌 아님');
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select results_eq($$select conflict, previous_by_name from public.update_note_memo('f1000000-0000-0000-0000-000000000001', '지수 base 없이', null)$$,
  $$values (true, '소유자'::text)$$, 'NOTE-04: 본 시각 없이(null) 저장해도 다른 사람이 마지막으로 저장했으면 충돌');
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_like($$select public.update_note_memo('f1000000-0000-0000-0000-000000000001', repeat('가', 2001), null)$$, '%notes_memo_length%',
  'NOTE-04 경계: 메모는 2,000자까지 (2,001자 거부)');
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select throws_like($$select public.update_note_memo('f1000000-0000-0000-0000-000000000001', '침입', null)$$, '%NOTE_NOT_MEMBER%',
  'NOTE-03: 멤버가 아니면 메모를 고칠 수 없다');
select is((select count(*) from public.my_notes()), 0::bigint, 'NOTE-09: 멤버가 아니면 목록에 없다');

-- ── NOTE-05·07·06 항목·좋아요·댓글 → 활동 기록
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
insert into public.note_items (id, note_id, title, added_by) values ('f2000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', '흑돼지 맛집', 'f0000000-0000-0000-0000-0000000000a2');
insert into public.note_item_likes (note_item_id, user_id) values ('f2000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-0000000000a2');
insert into public.note_comments (note_item_id, user_id, body) values ('f2000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-0000000000a2', '여기 꼭 가자');
select results_eq(
  $$select type, payload->>'title' from public.note_activities where note_id = 'f1000000-0000-0000-0000-000000000001' and type in ('item_added','liked','commented') order by created_at$$,
  $$values ('item_added'::text, '흑돼지 맛집'::text), ('liked', '흑돼지 맛집'), ('commented', '흑돼지 맛집')$$,
  'NOTE-08: 항목 추가·좋아요·댓글이 활동으로 남는다 (항목 제목 포함)');
select ok(exists (select 1 from pg_trigger where tgname = 'note_likes_touch' and tgrelid = 'public.note_item_likes'::regclass)
          and exists (select 1 from pg_trigger where tgname = 'note_comments_touch' and tgrelid = 'public.note_comments'::regclass),
  'NOTE-06: 좋아요·댓글 변경은 항목을 건드린다 (실제 이벤트 도착은 실시간 통합 테스트)');
select throws_ok($$insert into public.note_items (note_id, title, url, added_by) values ('f1000000-0000-0000-0000-000000000001', '위험', 'javascript:alert(1)', 'f0000000-0000-0000-0000-0000000000a2')$$,
  '23514', null, '보안: 노트 항목 링크는 http(s)만 (javascript: 거부)');
delete from public.note_items where id = 'f2000000-0000-0000-0000-000000000001';
select results_eq($$select actor_id, payload->>'title' from public.note_activities where type = 'item_removed'$$,
  $$values ('f0000000-0000-0000-0000-0000000000a2'::uuid, '흑돼지 맛집'::text)$$, 'NOTE-07·08: 항목 빼기는 뺀 사람으로 기록');

-- ── NOTE-09 목록 카드
select results_eq($$select title, my_role, member_count, item_count, last_activity->>'type', last_activity->>'actor_name' from public.my_notes()$$,
  $$values ('제주 3박 4일'::text, 'member'::text, 2, 0, 'item_removed'::text, '지수'::text)$$,
  'NOTE-09: 이름·내 역할·멤버 수·항목 수·마지막 활동(누가·무엇)');
select is((select jsonb_agg(m->>'display_name') from public.my_notes(), jsonb_array_elements(members) m), '["소유자", "지수"]'::jsonb,
  'NOTE-09: 멤버 아바타는 먼저 들어온 순');

-- ── NOTE-12 항목 300개
reset role;
insert into public.note_items (note_id, title, added_by)
  select 'f1000000-0000-0000-0000-000000000001', '항목 ' || g, 'f0000000-0000-0000-0000-0000000000a2' from generate_series(1, 300) g;
select is((select count(*) from public.note_items where note_id = 'f1000000-0000-0000-0000-000000000001'), 300::bigint, 'NOTE-12 경계: 300개까지');
set local role authenticated;
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_like($$insert into public.note_items (note_id, title, added_by) values ('f1000000-0000-0000-0000-000000000001', '301번째', 'f0000000-0000-0000-0000-0000000000a2')$$,
  '%NOTE_ITEMS_FULL%', 'NOTE-12 경계: 301번째 항목 거부');

-- ── NOTE-12 멤버 20명 (지금 2명 → 18명 더 = 20명, 21번째 거부)
reset role;
insert into auth.users (id, email) select ('f9000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 'filler' || g || '@test.local' from generate_series(1, 19) g;
insert into public.profiles (id, display_name, avatar_color) select ('f9000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, '채움' || g, '#208AEF' from generate_series(1, 19) g;
insert into public.note_members (note_id, user_id, role) select 'f1000000-0000-0000-0000-000000000001', ('f9000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 'member' from generate_series(1, 18) g;
select is((select count(*) from public.note_members where note_id = 'f1000000-0000-0000-0000-000000000001'), 20::bigint, 'NOTE-12 경계: 20명까지');
set local role authenticated;
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select token as full_token from public.create_invite('f1000000-0000-0000-0000-000000000001') \gset
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select is((select status from public.invite_info(:'full_token')), 'full', 'NOTE-12: 20명이면 초대 상태 full');
select throws_like(format('select public.accept_invite(%L)', :'full_token'), '%NOTE_FULL%', 'NOTE-12 경계: 21번째 참여 거부');

-- ── NOTE-11 나가기·내보내기 → 활동
set local request.jwt.claims to '{"sub":"f9000000-0000-0000-0000-000000000001","role":"authenticated"}';
delete from public.note_members where note_id = 'f1000000-0000-0000-0000-000000000001' and user_id = 'f9000000-0000-0000-0000-000000000001';
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a1","role":"authenticated"}'; -- 나간 사람은 더 이상 활동을 못 본다
select results_eq($$select actor_id, payload from public.note_activities where type = 'left' and actor_id = 'f9000000-0000-0000-0000-000000000001'$$,
  $$values ('f9000000-0000-0000-0000-000000000001'::uuid, null::jsonb)$$, 'NOTE-11·08: 멤버가 나가면 본인 left');
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
delete from public.note_members where note_id = 'f1000000-0000-0000-0000-000000000001' and user_id = 'f9000000-0000-0000-0000-000000000002';
select results_eq($$select actor_id, payload->>'removed_user_id' from public.note_activities where type = 'left' and actor_id = 'f0000000-0000-0000-0000-0000000000a1'$$,
  $$values ('f0000000-0000-0000-0000-0000000000a1'::uuid, 'f9000000-0000-0000-0000-000000000002'::text)$$, 'NOTE-11·08: 소유자가 내보내면 내보낸 사람·나간 사람 기록');
set local request.jwt.claims to '{"sub":"f9000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_like(format('select public.accept_invite(%L)', :'full_token'), '%INVITE_REVOKED%',
  'NOTE-11: 내보낸 사람은 남아 있던 초대 링크로 다시 들어올 수 없다 (내보내면 링크 무효)');
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select count(*) from public.note_activities where type = 'joined' and note_id = 'f1000000-0000-0000-0000-000000000001'), 19::bigint,
  'NOTE-08: 참여 활동 (지수 1 + 채움 18)');

-- ── NOTE-11 소유권 이전
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_like($$select public.transfer_ownership('f1000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-0000000000a2')$$, '%NOTE_NOT_OWNER%',
  'NOTE-11: 멤버는 소유권을 넘길 수 없다');
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_like($$select public.transfer_ownership('f1000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-0000000000a4')$$, '%NOTE_NOT_MEMBER%',
  'NOTE-11: 멤버가 아닌 사람에게는 넘길 수 없다');
delete from public.note_members where note_id = 'f1000000-0000-0000-0000-000000000001' and user_id = 'f0000000-0000-0000-0000-0000000000a1';
select is((select count(*) from public.note_members where user_id = 'f0000000-0000-0000-0000-0000000000a1' and note_id = 'f1000000-0000-0000-0000-000000000001'), 1::bigint,
  'NOTE-11: 소유자는 소유권 이전 전에 나갈 수 없다');
select lives_ok($$select public.transfer_ownership('f1000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-0000000000a2')$$, 'NOTE-11: 소유권 이전');
select results_eq($$select user_id, role from public.note_members where note_id = 'f1000000-0000-0000-0000-000000000001' and role = 'owner'$$,
  $$values ('f0000000-0000-0000-0000-0000000000a2'::uuid, 'owner'::text)$$, 'NOTE-11: 받은 사람이 유일한 소유자');
select is((select owner_id from public.notes where id = 'f1000000-0000-0000-0000-000000000001'), 'f0000000-0000-0000-0000-0000000000a2'::uuid,
  'NOTE-11: 노트 소유자도 바뀐다 (이름 변경·삭제 권한이 따라감)');
delete from public.note_members where note_id = 'f1000000-0000-0000-0000-000000000001' and user_id = 'f0000000-0000-0000-0000-0000000000a1';
select is((select count(*) from public.note_members where user_id = 'f0000000-0000-0000-0000-0000000000a1' and note_id = 'f1000000-0000-0000-0000-000000000001'), 0::bigint,
  'NOTE-11: 소유권을 넘긴 뒤에는 나갈 수 있다');

-- ── NOTE-11 노트 삭제(새 소유자): 연쇄 삭제가 활동 기록 때문에 실패하지 않는다
set local request.jwt.claims to '{"sub":"f0000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$delete from public.notes where id = 'f1000000-0000-0000-0000-000000000001'$$, 'NOTE-11: 소유자는 노트를 삭제한다 (항목·멤버·활동 연쇄 삭제)');
reset role;
select results_eq($$select (select count(*) from public.note_items where note_id = 'f1000000-0000-0000-0000-000000000001'),
                          (select count(*) from public.note_members where note_id = 'f1000000-0000-0000-0000-000000000001'),
                          (select count(*) from public.note_activities where note_id = 'f1000000-0000-0000-0000-000000000001')$$,
  $$values (0::bigint, 0::bigint, 0::bigint)$$, 'NOTE-11: 삭제 후 남는 행 없음');

-- ── 권한·실시간 설정
select ok(not has_function_privilege('anon', 'public.accept_invite(text)', 'execute')
          and not has_function_privilege('anon', 'public.invite_info(text)', 'execute'), 'GRANT: 로그인하지 않으면 초대를 조회·수락할 수 없다');
select set_eq($$select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'$$,
  array['notes','note_items','note_activities'],
  'NOTE-06: 실시간 발행은 앱이 구독하는 노트 표만 (좋아요·댓글·멤버 표는 DELETE가 RLS 없이 퍼지므로 발행하지 않음, 개인 아이템도 아님)');

select * from finish();
rollback;
