-- 보완: 공유 노트 권한표 쓰기 행 × 역할(소유자 A / 멤버 B·D / 비멤버 C), 컬럼 권한 우회, 멤버 조회 허용
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.local'),
  ('cccccccc-0000-0000-0000-000000000003', 'c@test.local'),
  ('dddddddd-0000-0000-0000-000000000004', 'd@test.local');
insert into public.profiles (id, display_name, avatar_color) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '소유자A', '#208AEF'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '멤버B', '#E5484D'),
  ('cccccccc-0000-0000-0000-000000000003', '외부C', '#30A46C'),
  ('dddddddd-0000-0000-0000-000000000004', '멤버D', '#F76B15');
insert into public.notes (id, owner_id, title) values
  ('22222222-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '제주'),
  ('22222222-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000003', 'C의 비밀 노트');
insert into public.note_members (note_id, user_id, role) values
  ('22222222-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'member'),
  ('22222222-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000004', 'member');
insert into public.note_items (id, note_id, title, added_by) values
  ('33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', '항목1', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('33333333-0000-0000-0000-000000000002', '22222222-0000-0000-0000-000000000001', '항목2', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('33333333-0000-0000-0000-000000000003', '22222222-0000-0000-0000-000000000001', '항목3', 'aaaaaaaa-0000-0000-0000-000000000001');
insert into public.note_item_likes (note_item_id, user_id) values
  ('33333333-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001');

-- ════════ C (비멤버) ════════
set local role authenticated;
set local request.jwt.claims to '{"sub":"cccccccc-0000-0000-0000-000000000003","role":"authenticated"}';
select is((select count(*) from public.note_item_likes), 0::bigint, 'NOTE-03 보기: 비멤버는 좋아요 조회 불가');
select throws_ok(
  $$insert into public.note_item_likes (note_item_id, user_id) values ('33333333-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000003')$$,
  '42501', null, 'NOTE-06 좋아요: 비멤버 불가');
select throws_ok(
  $$insert into public.note_comments (note_item_id, user_id, body) values ('33333333-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000003', '끼어들기')$$,
  '42501', null, 'NOTE-06 댓글 작성: 비멤버 불가');
delete from public.note_items where id = '33333333-0000-0000-0000-000000000001';
reset role;
select is((select count(*) from public.note_items where id = '33333333-0000-0000-0000-000000000001'), 1::bigint,
  'NOTE-07 항목 빼기: 비멤버 불가');

-- ════════ B (멤버) ════════
set local role authenticated;
set local request.jwt.claims to '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}';
-- 조회 허용 (정확한 개수)
select is((select count(*) from public.notes), 1::bigint, 'NOTE-03 보기: 멤버는 자기 노트만 (다른 노트는 안 보임)');
select is((select count(*) from public.note_items), 3::bigint, 'NOTE-03 보기: 멤버는 항목 조회');
select is((select count(*) from public.note_members), 3::bigint, 'NOTE-09 보기: 멤버는 멤버 목록 조회 (소유자 포함 3명)');
select is((select count(*) from public.note_activities), 7::bigint, 'NOTE-08 보기: 멤버는 활동 조회 (생성 1 + 참여 2 + 항목 추가 3 + 좋아요 1 — M7 활동 트리거)');
select is((select count(*) from public.note_item_likes), 1::bigint, 'NOTE-06 보기: 멤버는 좋아요 조회');
-- 댓글
select lives_ok(
  $$insert into public.note_comments (id, note_item_id, user_id, body) values ('44444444-0000-0000-0000-00000000000b', '33333333-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'B 댓글')$$,
  'NOTE-06 댓글 작성: 멤버 가능');
select throws_ok(
  $$insert into public.note_comments (note_item_id, user_id, body) values ('33333333-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '사칭 댓글')$$,
  '42501', null, 'NOTE-06 댓글 작성: 다른 사람 이름으로 불가');
select throws_ok(
  $$insert into public.note_comments (note_item_id, user_id, body) values ('33333333-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', repeat('가', 301))$$,
  '23514', null, 'NOTE-06 댓글: 301자 거부');
-- 좋아요
select throws_ok(
  $$insert into public.note_item_likes (note_item_id, user_id) values ('33333333-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001')$$,
  '42501', null, 'NOTE-06 좋아요: 다른 사람 이름으로 불가');
select lives_ok(
  $$insert into public.note_item_likes (note_item_id, user_id) values ('33333333-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002')$$,
  'NOTE-06 좋아요: 멤버 본인 가능');
select throws_ok(
  $$insert into public.note_item_likes (note_item_id, user_id) values ('33333333-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002')$$,
  '23505', null, 'NOTE-06 좋아요: 멤버당 1회');
delete from public.note_item_likes where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'; -- 타인 좋아요 취소 시도
delete from public.note_item_likes where note_item_id = '33333333-0000-0000-0000-000000000002' and user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
-- 항목 빼기 (모든 멤버 가능)
delete from public.note_items where id = '33333333-0000-0000-0000-000000000003';
-- 컬럼 권한 우회 시도
select throws_ok(
  $$update public.note_members set note_id = '22222222-0000-0000-0000-000000000002' where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$,
  '42501', null, 'NOTE-02: 멤버 행의 note_id를 바꿔 다른 노트에 들어갈 수 없다');
select throws_ok(
  $$update public.note_members set role = 'owner' where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$,
  '42501', null, 'NOTE-11: 멤버가 스스로 소유자가 될 수 없다');
select lives_ok(
  $$update public.note_members set push_enabled = false where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$,
  'NOTE-10: 멤버는 노트별 알림을 끌 수 있다');
update public.note_members set push_enabled = false where user_id = 'dddddddd-0000-0000-0000-000000000004'; -- 타인 설정
reset role;

select is((select count(*) from public.note_item_likes where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 1::bigint,
  'NOTE-06 좋아요: 타인 좋아요는 취소할 수 없다');
select is((select count(*) from public.note_item_likes where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 0::bigint,
  'NOTE-06 좋아요: 본인 좋아요 취소 가능');
select is((select count(*) from public.note_items where id = '33333333-0000-0000-0000-000000000003'), 0::bigint,
  'NOTE-07 항목 빼기: 멤버 가능');
select is((select push_enabled from public.note_members where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'), false,
  'NOTE-10: 본인 알림 설정 반영');
select is((select push_enabled from public.note_members where user_id = 'dddddddd-0000-0000-0000-000000000004'), true,
  'NOTE-10: 다른 멤버의 알림 설정은 바꿀 수 없다');

-- ════════ D (멤버) 나가기 ════════
set local role authenticated;
set local request.jwt.claims to '{"sub":"dddddddd-0000-0000-0000-000000000004","role":"authenticated"}';
delete from public.note_members where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'; -- 다른 멤버 내보내기 시도
delete from public.note_members where user_id = 'dddddddd-0000-0000-0000-000000000004'; -- 본인 나가기
select is((select count(*) from public.notes), 0::bigint, 'NOTE-11: 나간 멤버는 더 이상 노트를 볼 수 없다');
reset role;
select is((select count(*) from public.note_members where user_id = 'dddddddd-0000-0000-0000-000000000004'), 0::bigint,
  'NOTE-11 나가기: 멤버 가능');
select is((select count(*) from public.note_members where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 1::bigint,
  'NOTE-11 멤버 내보내기: 멤버는 다른 멤버를 내보낼 수 없다');

-- ════════ A (소유자) ════════
set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}';
select is((select count(*) from public.notes), 1::bigint, 'NOTE-03: 소유자에게도 남의 노트는 안 보인다');
select throws_ok(
  $$update public.notes set owner_id = 'bbbbbbbb-0000-0000-0000-000000000002' where id = '22222222-0000-0000-0000-000000000001'$$,
  '42501', null, 'NOTE-11: 소유권은 테이블 직접 수정으로 넘길 수 없다 (transfer_ownership RPC로만)');
select throws_ok(
  $$update public.notes set deleted_at = now() where id = '22222222-0000-0000-0000-000000000001'$$,
  '42501', null, 'NOTE-11: deleted_at은 직접 수정할 수 없다 (소프트 삭제는 서버 전용)');
reset role;

-- 서버가 소프트 삭제한 노트는 멤버에게 보이지 않는다
update public.notes set deleted_at = now() where id = '22222222-0000-0000-0000-000000000001';
set local role authenticated;
set local request.jwt.claims to '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}';
select is((select count(*) from public.notes), 0::bigint, 'NOTE-11: 소프트 삭제된 노트는 목록에서 사라진다');
select is((select count(*) from public.note_items), 0::bigint, 'NOTE-11: 소프트 삭제된 노트의 항목도 안 보인다');
reset role;

-- 소유자 하드 삭제
set local role authenticated;
set local request.jwt.claims to '{"sub":"cccccccc-0000-0000-0000-000000000003","role":"authenticated"}';
select lives_ok($$delete from public.notes where id = '22222222-0000-0000-0000-000000000002'$$, 'NOTE-11 노트 삭제: 소유자 가능 (삭제)');
reset role;
select is((select count(*) from public.notes where id = '22222222-0000-0000-0000-000000000002'), 0::bigint,
  'NOTE-11: 소유자 삭제가 반영된다');

select * from finish();
rollback;
