-- M1 RLS: 공유 노트 권한표 (PRD 7.12 NOTE-03, 8장 RLS 요약)
-- 역할: A = 소유자, B = 멤버, C = 비멤버. 초대·메모 RPC는 M7에서 추가 테스트.
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

-- ── 준비
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.local'),
  ('cccccccc-0000-0000-0000-000000000003', 'c@test.local');
insert into public.profiles (id, display_name, avatar_color) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '소유자A', '#208AEF'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '멤버B', '#E5484D'),
  ('cccccccc-0000-0000-0000-000000000003', '외부C', '#30A46C');
insert into public.items (id, user_id, title) values
  ('11111111-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'A의 아이템'),
  ('11111111-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'B의 아이템');

-- A가 직접 노트를 만든다 (insert ... returning 이 RLS select를 통과해야 함)
set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  $$insert into public.notes (id, owner_id, title) values ('22222222-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '제주 3박 4일') returning id$$,
  'NOTE-01: 로그인 사용자가 노트를 만들고 바로 조회할 수 있다'
);
select throws_ok(
  $$insert into public.notes (owner_id, title) values ('bbbbbbbb-0000-0000-0000-000000000002', '남의 이름으로')$$,
  '42501', null,
  'NOTE-01: 다른 사람을 소유자로 노트를 만들 수 없다'
);
reset role;

-- B를 멤버로 추가 (M7에서는 accept_invite RPC가 수행), 항목·댓글·초대 준비
insert into public.note_members (note_id, user_id, role) values
  ('22222222-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'member');
insert into public.note_items (id, note_id, title, added_by) values
  ('33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', '협재 해변 카페', 'aaaaaaaa-0000-0000-0000-000000000001');
insert into public.note_comments (id, note_item_id, user_id, body) values
  ('44444444-0000-0000-0000-00000000000a', '33333333-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'A 댓글'),
  ('44444444-0000-0000-0000-00000000000b', '33333333-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'B 댓글');
insert into public.note_invites (note_id, token, created_by, expires_at) values
  ('22222222-0000-0000-0000-000000000001', 'tok', 'aaaaaaaa-0000-0000-0000-000000000001', now() + interval '7 days');

-- ════════ C (비멤버) ════════
set local role authenticated;
set local request.jwt.claims to '{"sub":"cccccccc-0000-0000-0000-000000000003","role":"authenticated"}';
select is((select count(*) from public.notes), 0::bigint, 'NOTE-03 권한표 보기: 비멤버는 노트 조회 불가');
select is((select count(*) from public.note_members), 0::bigint, 'NOTE-03 권한표 보기: 비멤버는 멤버 목록 조회 불가');
select is((select count(*) from public.note_items), 0::bigint, 'NOTE-03 권한표 보기: 비멤버는 항목 조회 불가');
select is((select count(*) from public.note_comments), 0::bigint, 'NOTE-03 권한표 보기: 비멤버는 댓글 조회 불가');
select is((select count(*) from public.note_activities), 0::bigint, 'NOTE-03 권한표 보기: 비멤버는 활동 조회 불가');
select is((select count(*) from public.profiles), 1::bigint, 'AUTH-02: 비멤버에게 노트 멤버 프로필이 보이지 않는다');
select throws_ok(
  $$insert into public.note_members (note_id, user_id, role) values ('22222222-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000003', 'member')$$,
  '42501', null,
  'NOTE-02: 초대 없이 스스로 멤버가 될 수 없다 (accept_invite RPC로만)'
);
select throws_ok(
  $$insert into public.note_items (note_id, title, added_by) values ('22222222-0000-0000-0000-000000000001', '끼어들기', 'cccccccc-0000-0000-0000-000000000003')$$,
  '42501', null,
  'NOTE-03 권한표 항목 추가: 비멤버 불가'
);
reset role;

-- ════════ B (멤버) ════════
set local role authenticated;
set local request.jwt.claims to '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}';
select is((select count(*) from public.notes), 1::bigint, 'NOTE-03 권한표 보기: 멤버는 노트 조회');
select is((select count(*) from public.note_comments), 2::bigint, 'NOTE-03 권한표 보기: 멤버는 댓글 조회');
select is((select count(*) from public.profiles), 2::bigint, 'AUTH-02: 멤버에게 같은 노트 멤버 프로필이 보인다');
select is((select count(*) from public.note_invites), 0::bigint, 'NOTE-03 권한표 초대 링크: 멤버는 초대 토큰 조회 불가');

select lives_ok(
  $$insert into public.note_items (note_id, source_item_id, title, added_by) values ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-00000000000b', 'B가 담은 항목', 'bbbbbbbb-0000-0000-0000-000000000002')$$,
  'NOTE-03 권한표 항목 추가: 멤버 가능 (본인 아이템 원본)'
);
select throws_ok(
  $$insert into public.note_items (note_id, source_item_id, title, added_by) values ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-00000000000a', '남의 원본', 'bbbbbbbb-0000-0000-0000-000000000002')$$,
  '42501', null,
  'NOTE-05: 타인 아이템을 원본으로 담을 수 없다'
);
select throws_ok(
  $$insert into public.note_items (note_id, title, added_by) values ('22222222-0000-0000-0000-000000000001', '사칭', 'aaaaaaaa-0000-0000-0000-000000000001')$$,
  '42501', null,
  'NOTE-05: added_by를 다른 사람으로 기록할 수 없다'
);
select lives_ok(
  $$insert into public.note_item_likes (note_item_id, user_id) values ('33333333-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002')$$,
  'NOTE-03 권한표 좋아요: 멤버 가능'
);
select throws_ok(
  $$insert into public.note_activities (note_id, actor_id, type) values ('22222222-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'joined')$$,
  '42501', null,
  'NOTE-08: 활동 기록은 직접 쓸 수 없다 (트리거·RPC 전용)'
);
select throws_ok(
  $$update public.notes set memo = '직접 수정' where id = '22222222-0000-0000-0000-000000000001'$$,
  '42501', null,
  'NOTE-04: 메모는 테이블 직접 수정 불가 (update_note_memo RPC로만)'
);

-- 반영되지 않아야 하는 시도들 (RLS로 0행 처리)
update public.notes set title = '멤버가 바꾼 이름' where id = '22222222-0000-0000-0000-000000000001';
delete from public.note_comments where id = '44444444-0000-0000-0000-00000000000a';
delete from public.note_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
delete from public.notes where id = '22222222-0000-0000-0000-000000000001';
-- 허용되는 시도: 본인 댓글 삭제
delete from public.note_comments where id = '44444444-0000-0000-0000-00000000000b';
reset role;

select is((select title from public.notes where id = '22222222-0000-0000-0000-000000000001'), '제주 3박 4일',
  'NOTE-03 권한표 노트 이름 변경: 멤버 불가');
select is((select count(*) from public.note_comments where id = '44444444-0000-0000-0000-00000000000a'), 1::bigint,
  'NOTE-03 권한표 타인 댓글 삭제: 멤버 불가');
select is((select count(*) from public.note_comments where id = '44444444-0000-0000-0000-00000000000b'), 0::bigint,
  'NOTE-03 권한표 본인 댓글 삭제: 멤버 가능');
select is((select count(*) from public.note_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 1::bigint,
  'NOTE-03 권한표 멤버 내보내기: 멤버 불가');
select is((select count(*) from public.notes where id = '22222222-0000-0000-0000-000000000001'), 1::bigint,
  'NOTE-03 권한표 노트 삭제: 멤버 불가');

-- ════════ A (소유자) ════════
insert into public.note_comments (id, note_item_id, user_id, body) values
  ('44444444-0000-0000-0000-00000000000c', '33333333-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'B 댓글2');
set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}';
select is((select count(*) from public.note_invites), 1::bigint, 'NOTE-03 권한표 초대 링크: 소유자는 조회 가능');
update public.notes set title = '제주 4박 5일' where id = '22222222-0000-0000-0000-000000000001';
delete from public.note_comments where id = '44444444-0000-0000-0000-00000000000c';
-- 소유자는 소유권 이전 전에는 나갈 수 없다 (NOTE-11)
delete from public.note_members where note_id = '22222222-0000-0000-0000-000000000001' and user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
reset role;

select is((select title from public.notes where id = '22222222-0000-0000-0000-000000000001'), '제주 4박 5일',
  'NOTE-03 권한표 노트 이름 변경: 소유자 가능');
select is((select count(*) from public.note_comments where id = '44444444-0000-0000-0000-00000000000c'), 0::bigint,
  'NOTE-03 권한표 타인 댓글 삭제: 소유자 가능');
select is((select count(*) from public.note_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 1::bigint,
  'NOTE-11: 소유자는 소유권 이전 전에 나갈 수 없다');

-- 소유자가 B를 내보낸다
set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}';
delete from public.note_members where user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
reset role;
select is((select count(*) from public.note_members where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0::bigint,
  'NOTE-03 권한표 멤버 내보내기: 소유자 가능');

select * from finish();
rollback;
