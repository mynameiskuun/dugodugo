-- M1 스키마·트리거 검증 (PRD 8장, CAT-01, ITEM-01/02, 12장 엣지 케이스)
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

-- 테스트 사용자
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.local'),
  ('cccccccc-0000-0000-0000-000000000003', 'c@test.local'); -- C는 프로필 제약 테스트용 (프로필 없음)
insert into public.profiles (id, display_name, avatar_color) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '사용자A', '#208AEF'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '사용자B', '#E5484D');

-- ── 모든 public 테이블에 RLS가 켜져 있다 (새 테이블 추가 시 누락 감지)
select is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0::bigint,
  'RLS: public 스키마의 모든 테이블에 RLS 활성화'
);

-- ── CAT-01: 가입(프로필 생성) 시 기본 카테고리 7개, 순서 유지
select results_eq(
  $$select name from public.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' order by sort_order$$,
  $$values ('여행'), ('데이트'), ('맛집'), ('커리어'), ('경제'), ('취미'), ('기타')$$,
  'CAT-01: 기본 카테고리 7개가 정해진 순서로 생성된다'
);
select is(
  (select count(*) from public.categories where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'),
  7::bigint,
  'CAT-01: 사용자마다 별도로 생성된다'
);
select throws_ok(
  $$insert into public.categories (user_id, name, sort_order) values ('aaaaaaaa-0000-0000-0000-000000000001', '여행', 9)$$,
  '23505', null,
  'CAT-02: 같은 사용자의 카테고리 이름 중복 불가'
);

-- ── AUTH-02: 표시 이름 2~12자
select throws_ok(
  $$insert into public.profiles (id, display_name, avatar_color) values ('cccccccc-0000-0000-0000-000000000003', '가', '#000000')$$,
  '23514', null,
  'AUTH-02: 표시 이름 1자는 거부'
);
select throws_ok(
  $$insert into public.profiles (id, display_name, avatar_color) values ('cccccccc-0000-0000-0000-000000000003', repeat('가', 13), '#000000')$$,
  '23514', null,
  'AUTH-02: 표시 이름 13자는 거부'
);
select throws_ok(
  $$insert into public.profiles (id, display_name, avatar_color) values ('cccccccc-0000-0000-0000-000000000003', '정상이름', 'blue')$$,
  '23514', null,
  'AUTH-02: 아바타 색은 #RRGGBB 형식만'
);
select lives_ok(
  $$insert into public.profiles (id, display_name, avatar_color) values ('cccccccc-0000-0000-0000-000000000003', repeat('가', 12), '#000000')$$,
  'AUTH-02: 표시 이름 12자는 허용 (경계)'
);

-- ── ITEM-01/02: 제목 정리와 pending/ready
insert into public.items (id, user_id, title) values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '   '),
  ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '  제주 카페  '),
  ('11111111-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', null);

select is((select title from public.items where id = '11111111-0000-0000-0000-000000000001'), null,
  'ITEM-01: 공백만 있는 제목은 미입력(null)');
select is((select status from public.items where id = '11111111-0000-0000-0000-000000000001'), 'pending',
  'ITEM-02: 제목이 공백뿐이면 pending');
select is((select title from public.items where id = '11111111-0000-0000-0000-000000000002'), '제주 카페',
  'ITEM-01: 제목 앞뒤 공백 제거');
select is((select status from public.items where id = '11111111-0000-0000-0000-000000000002'), 'ready',
  'ITEM-02: 제목이 있으면 ready');
select is((select status from public.items where id = '11111111-0000-0000-0000-000000000003'), 'pending',
  'ITEM-02: 제목 null이면 pending');

update public.items set title = '성수 카페' where id = '11111111-0000-0000-0000-000000000003';
select is((select status from public.items where id = '11111111-0000-0000-0000-000000000003'), 'ready',
  'ITEM-02: 나중에 제목을 입력하면 ready로 바뀐다');

update public.items set title = '' where id = '11111111-0000-0000-0000-000000000002';
select is((select status from public.items where id = '11111111-0000-0000-0000-000000000002'), 'pending',
  'ITEM-02: 제목을 지우면 다시 pending');

update public.items set status = 'ready' where id = '11111111-0000-0000-0000-000000000001';
select is((select status from public.items where id = '11111111-0000-0000-0000-000000000001'), 'pending',
  'ITEM-02: 제목 없이 status만 ready로 바꿀 수 없다');

select lives_ok(
  $$insert into public.items (user_id, title) values ('aaaaaaaa-0000-0000-0000-000000000001', repeat('가', 60))$$,
  'ITEM-01: 제목 60자 허용'
);
select throws_ok(
  $$insert into public.items (user_id, title) values ('aaaaaaaa-0000-0000-0000-000000000001', repeat('가', 61))$$,
  '23514', null,
  'ITEM-01: 제목 61자 거부'
);
select throws_ok(
  $$insert into public.items (user_id, memo) values ('aaaaaaaa-0000-0000-0000-000000000001', repeat('가', 501))$$,
  '23514', null,
  'ITEM-01: 메모 501자 거부'
);

-- ── RULE-01 안전장치: 폐쇄형 아이템에는 서버 og 메타데이터가 들어갈 수 없다
select throws_ok(
  $$insert into public.items (user_id, url, platform, is_closed, og_image_url)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'https://www.instagram.com/p/x/', 'instagram', true, 'https://cdn.example/x.jpg')$$,
  '23514', null,
  'RULE-01: 폐쇄형 아이템에 og_image_url 저장 거부'
);

-- ── 카테고리: 다른 사용자 카테고리 참조 불가, 삭제 시 미분류 (12장)
select throws_ok(
  format(
    $$insert into public.items (user_id, title, category_id) values ('aaaaaaaa-0000-0000-0000-000000000001', '남의 카테고리', %L)$$,
    (select id from public.categories where user_id = 'bbbbbbbb-0000-0000-0000-000000000002' and name = '여행')
  ),
  '23503', null,
  'CAT: 다른 사용자의 카테고리를 참조할 수 없다'
);

update public.items
set category_id = (select id from public.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and name = '맛집')
where id = '11111111-0000-0000-0000-000000000003';
delete from public.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and name = '맛집';
select results_eq(
  $$select category_id, user_id from public.items where id = '11111111-0000-0000-0000-000000000003'$$,
  $$values (null::uuid, 'aaaaaaaa-0000-0000-0000-000000000001'::uuid)$$,
  'CAT-02: 카테고리 삭제 시 아이템은 미분류(category_id null), user_id는 유지'
);

-- ── 알림: 타입별 필드 조합
select throws_ok(
  $$insert into public.reminders (item_id, user_id, type, every_days, next_fire_at)
    values ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'date', 7, now() + interval '1 day')$$,
  '23514', null,
  'REM-01: 날짜 기준 알림에 반복 주기만 있으면 거부'
);
select throws_ok(
  $$insert into public.reminders (item_id, user_id, type, every_days, next_fire_at)
    values ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'repeat', 10, now() + interval '1 day')$$,
  '23514', null,
  'REM-01: 반복 주기는 7·14·30일만'
);

-- ── 노트 생성 시 소유자가 owner 멤버로 등록되고 활동이 남는다
insert into public.notes (id, owner_id, title) values
  ('22222222-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '제주 3박 4일');
select results_eq(
  $$select user_id, role from public.note_members where note_id = '22222222-0000-0000-0000-000000000001'$$,
  $$values ('aaaaaaaa-0000-0000-0000-000000000001'::uuid, 'owner'::text)$$,
  'NOTE-01: 생성자 = 소유자(owner 멤버)'
);
select results_eq(
  $$select actor_id, type from public.note_activities where note_id = '22222222-0000-0000-0000-000000000001'$$,
  $$values ('aaaaaaaa-0000-0000-0000-000000000001'::uuid, 'created'::text)$$,
  'NOTE-08: 노트 생성 활동이 기록된다'
);

select * from finish();
rollback;
