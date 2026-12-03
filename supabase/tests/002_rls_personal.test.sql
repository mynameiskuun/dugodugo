-- M1 RLS: 개인 데이터는 본인만 (PRD 8장 RLS 요약, M1 완료 기준 "타인 데이터 접근 차단")
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

-- ── 준비 (postgres 권한)
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.local');
insert into public.profiles (id, display_name, avatar_color) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '사용자A', '#208AEF'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '사용자B', '#E5484D');
insert into public.items (id, user_id, title, memo) values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'A의 아이템', 'A 메모');
-- 경로는 {user_id}/{item_id}/{shot_id}.jpg (M5 item_shots_guard)
insert into public.item_shots (id, item_id, storage_path, sort_order) values
  ('55555555-0000-0000-0000-0000000000a1', '11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001/11111111-0000-0000-0000-000000000001/55555555-0000-0000-0000-0000000000a1.jpg', 0);
insert into public.reminders (item_id, user_id, type, target_date, lead_days, next_fire_at) values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'date', current_date + 10, 1, now() + interval '9 days');
insert into public.reminder_deliveries (reminder_id, user_id, item_id, fire_at)
  select id, user_id, item_id, now() from public.reminders;
insert into public.push_tokens (user_id, token, platform) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'tok-a', 'web');

-- ── B로 로그인: A의 데이터는 보이지 않는다
set local role authenticated;
set local request.jwt.claims to '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}';

select is((select count(*) from public.items), 0::bigint, 'RLS(PRD 8장) items: 타인 아이템 조회 불가');
select is((select count(*) from public.item_shots), 0::bigint, 'RLS(PRD 8장) item_shots: 타인 스크린샷 조회 불가');
select is((select count(*) from public.reminders), 0::bigint, 'RLS(PRD 8장) reminders: 타인 알림 조회 불가');
select is((select count(*) from public.reminder_deliveries), 0::bigint, 'RLS(PRD 8장) reminder_deliveries: 타인 발송 기록 조회 불가');
select is((select count(*) from public.push_tokens), 0::bigint, 'RLS(PRD 8장) push_tokens: 타인 토큰 조회 불가');
select is((select count(*) from public.categories), 7::bigint, 'RLS(PRD 8장) categories: 본인 카테고리 7개만 보인다');
select is((select count(*) from public.profiles), 1::bigint, 'RLS(PRD 8장) profiles: 노트를 함께 쓰지 않는 타인 프로필 조회 불가');

-- 쓰기 시도
select throws_ok(
  $$insert into public.items (user_id, title) values ('aaaaaaaa-0000-0000-0000-000000000001', '대신 저장')$$,
  '42501', null,
  'RLS(PRD 8장) items: 타인 user_id로 아이템 생성 불가'
);
select throws_ok(
  $$insert into public.item_shots (item_id, storage_path, sort_order) values ('11111111-0000-0000-0000-000000000001', 'x', 1)$$,
  '42501', null,
  'RLS(PRD 8장) item_shots: 타인 아이템에 스크린샷 추가 불가'
);
select throws_ok(
  $$insert into public.categories (user_id, name, sort_order) values ('aaaaaaaa-0000-0000-0000-000000000001', '해킹', 9)$$,
  '42501', null,
  'RLS(PRD 8장) categories: 타인 카테고리 생성 불가'
);
select throws_ok(
  $$insert into public.reminder_deliveries (user_id, fire_at) values ('bbbbbbbb-0000-0000-0000-000000000002', now())$$,
  '42501', null,
  'RLS(PRD 8장) reminder_deliveries: 사용자는 본인 것이라도 발송 기록을 쓸 수 없다 (서버 전용)'
);

update public.items set title = '수정됨' where id = '11111111-0000-0000-0000-000000000001';
delete from public.items where id = '11111111-0000-0000-0000-000000000001';
update public.profiles set display_name = '탈취' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
-- 본인 아이템을 타인 소유로 바꾸는 것도 불가
insert into public.items (id, user_id, title) values
  ('11111111-0000-0000-0000-000000000009', 'bbbbbbbb-0000-0000-0000-000000000002', 'B의 아이템');
select throws_ok(
  $$update public.items set user_id = 'aaaaaaaa-0000-0000-0000-000000000001' where id = '11111111-0000-0000-0000-000000000009'$$,
  '42501', null,
  'RLS(PRD 8장) items: 본인 아이템의 소유자를 타인으로 바꿀 수 없다'
);

-- ── postgres로 돌아와 실제로 바뀌지 않았는지 확인
reset role;
select is((select title from public.items where id = '11111111-0000-0000-0000-000000000001'), 'A의 아이템',
  'RLS(PRD 8장) items: 타인 아이템 수정이 반영되지 않는다');
select is((select count(*) from public.items where id = '11111111-0000-0000-0000-000000000001'), 1::bigint,
  'RLS(PRD 8장) items: 타인 아이템 삭제가 반영되지 않는다');
select is((select display_name from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'), '사용자A',
  'RLS(PRD 8장) profiles: 타인 프로필 수정이 반영되지 않는다');

-- ── A로 로그인: 본인 데이터는 전체 권한
set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}';
select is((select count(*) from public.items), 1::bigint, 'RLS(PRD 8장) items: 본인 아이템 조회');
select is((select count(*) from public.reminder_deliveries), 1::bigint, 'REM-06: 본인 발송 기록 조회');
select lives_ok(
  $$update public.items set title = 'A가 수정' where id = '11111111-0000-0000-0000-000000000001'$$,
  'RLS(PRD 8장) items: 본인 아이템 수정 가능'
);
select is((select title from public.items where id = '11111111-0000-0000-0000-000000000001'), 'A가 수정',
  'RLS(PRD 8장) items: 본인 수정이 반영된다');
reset role;

-- ── 비로그인(anon)은 아무 테이블도 읽을 수 없다
set local role anon;
select throws_ok($$select * from public.items$$, '42501', null, 'anon: items 접근 거부');
select throws_ok($$select * from public.profiles$$, '42501', null, 'anon: profiles 접근 거부');
reset role;

select * from finish();
rollback;
