-- CAT-02 카테고리 추가·이름 변경·순서 변경·삭제 (PRD 7장)
-- "이름 1~10자, 중복 불가, 최대 30개. 삭제 시 해당 아이템은 미분류로" + 본인 것만(RLS)
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-0000000000d1', 'cat-a@test.local'),
  ('bbbbbbbb-0000-0000-0000-0000000000d2', 'cat-b@test.local');
insert into public.profiles (id, display_name, avatar_color) values
  ('aaaaaaaa-0000-0000-0000-0000000000d1', '사용자A', '#208AEF'),
  ('bbbbbbbb-0000-0000-0000-0000000000d2', '사용자B', '#E5484D');

set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-0000000000d1","role":"authenticated"}';

-- ── 추가
select is((select count(*) from public.categories), 7::bigint, 'CAT-01 전제: 가입 시 기본 카테고리 7개');
select lives_ok($$insert into public.categories (user_id, name) values ('aaaaaaaa-0000-0000-0000-0000000000d1', '운동')$$,
  'CAT-02: 카테고리 추가 (순서는 비워 보냄)');
select is((select sort_order from public.categories where name = '운동'), 7, 'CAT-02: 새 카테고리는 맨 뒤 (기본 0~6 다음 7)');
select lives_ok($$insert into public.categories (user_id, name) values ('aaaaaaaa-0000-0000-0000-0000000000d1', repeat('가', 10))$$,
  'CAT-02 경계: 10자 이름 허용');
select throws_ok($$insert into public.categories (user_id, name) values ('aaaaaaaa-0000-0000-0000-0000000000d1', repeat('가', 11))$$,
  '23514', null, 'CAT-02 경계: 11자 이름 거부');
select throws_ok($$insert into public.categories (user_id, name) values ('aaaaaaaa-0000-0000-0000-0000000000d1', '')$$,
  '23514', null, 'CAT-02 경계: 빈 이름 거부');
select throws_ok($$insert into public.categories (user_id, name) values ('aaaaaaaa-0000-0000-0000-0000000000d1', '   ')$$,
  '23514', null, 'CAT-02: 공백만 있는 이름 거부');
select throws_ok($$insert into public.categories (user_id, name) values ('aaaaaaaa-0000-0000-0000-0000000000d1', ' 여행')$$,
  '23514', null, 'CAT-02: 앞뒤 공백으로 중복을 우회할 수 없다');
select throws_ok($$insert into public.categories (user_id, name) values ('aaaaaaaa-0000-0000-0000-0000000000d1', '여행')$$,
  '23505', null, 'CAT-02: 같은 이름 중복 불가');
-- btrim이 못 지우는 공백(탭·줄바꿈·전각 공백 U+3000)도 앞뒤에 올 수 없다, 가운데 공백은 허용
select throws_ok($$insert into public.categories (user_id, name) values ('aaaaaaaa-0000-0000-0000-0000000000d1', E'\t여행')$$,
  '23514', null, 'CAT-02: 탭을 앞에 붙여 중복을 우회할 수 없다');
select throws_ok($$insert into public.categories (user_id, name) values ('aaaaaaaa-0000-0000-0000-0000000000d1', E'\n')$$,
  '23514', null, 'CAT-02: 줄바꿈만 있는 이름 거부');
select throws_ok($$insert into public.categories (user_id, name) values ('aaaaaaaa-0000-0000-0000-0000000000d1', U&'여행\3000')$$,
  '23514', null, 'CAT-02: 전각 공백(U+3000)을 뒤에 붙일 수 없다');
select lives_ok($$insert into public.categories (user_id, name) values ('aaaaaaaa-0000-0000-0000-0000000000d1', '여 행')$$,
  'CAT-02: 가운데 공백은 허용');
delete from public.categories where name = '여 행';

-- ── 최대 30개 (지금 9개 → 21개 더 넣어 30개, 31번째 거부)
select lives_ok($$insert into public.categories (user_id, name)
  select 'aaaaaaaa-0000-0000-0000-0000000000d1', '추가' || g from generate_series(1, 21) g$$,
  'CAT-02 경계: 30개까지 추가 가능');
select is((select count(*) from public.categories), 30::bigint, 'CAT-02 경계: 지금 30개');
select throws_like($$insert into public.categories (user_id, name) values ('aaaaaaaa-0000-0000-0000-0000000000d1', '서른하나')$$,
  '%CATEGORY_LIMIT%', 'CAT-02 경계: 31번째는 거부');

-- 다른 사용자의 개수와는 상관없다 (B는 기본 7개 + 1 가능)
set local request.jwt.claims to '{"sub":"bbbbbbbb-0000-0000-0000-0000000000d2","role":"authenticated"}';
select lives_ok($$insert into public.categories (user_id, name) values ('bbbbbbbb-0000-0000-0000-0000000000d2', '서른하나')$$,
  'CAT-02: 30개 제한은 사용자별 (A가 30개여도 B는 추가 가능)');

-- ── RLS: 남의 카테고리는 이름 변경·삭제·추가 불가
select throws_ok($$insert into public.categories (user_id, name) values ('aaaaaaaa-0000-0000-0000-0000000000d1', '끼워넣기')$$,
  '42501', null, 'RLS: 남의 user_id로 카테고리 추가 불가');
update public.categories set name = '바꿈' where user_id = 'aaaaaaaa-0000-0000-0000-0000000000d1';
delete from public.categories where user_id = 'aaaaaaaa-0000-0000-0000-0000000000d1';
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-0000000000d1","role":"authenticated"}';
select is((select count(*) from public.categories where name = '바꿈' or name = '여행'), 1::bigint,
  'RLS: 다른 사용자는 내 카테고리 이름을 바꾸거나 지울 수 없다 (여행 그대로)');

-- ── 이름 변경
select lives_ok($$update public.categories set name = '해외여행' where name = '여행'$$, 'CAT-02: 이름 변경');
select throws_ok($$update public.categories set name = '맛집' where name = '해외여행'$$, '23505', null, 'CAT-02: 이미 있는 이름으로 변경 불가');
select throws_ok($$update public.categories set name = repeat('가', 11) where name = '해외여행'$$, '23514', null, 'CAT-02 경계: 11자로 이름 변경 불가');
select throws_ok($$update public.categories set name = '' where name = '해외여행'$$, '23514', null, 'CAT-02 경계: 빈 이름으로 변경 불가');
select throws_ok($$update public.categories set name = ' 해외' where name = '해외여행'$$, '23514', null, 'CAT-02: 앞 공백 이름으로 변경 불가');

-- ── 삭제 → 그 카테고리의 아이템은 미분류 (아이템은 남는다)
select id as cat_food from public.categories where name = '맛집' \gset
insert into public.items (id, url, platform, is_closed, title, category_id) values
  ('d1000000-0000-0000-0000-00000000000a', 'https://youtu.be/cat02', 'youtube', false, '소금빵', :'cat_food');
delete from public.categories where name = '맛집';
select results_eq($$select category_id, title from public.items where id = 'd1000000-0000-0000-0000-00000000000a'$$,
  $$values (null::uuid, '소금빵'::text)$$, 'CAT-02: 삭제한 카테고리의 아이템은 미분류로 남는다');

-- ── 순서 변경 (전체 순서를 한 번에)
delete from public.categories where name like '추가%' or name in (repeat('가', 10), '운동');
select results_eq($$select name from public.categories order by sort_order$$,
  $$values ('해외여행'::text), ('데이트'), ('커리어'), ('경제'), ('취미'), ('기타')$$, '순서 변경 전제: 남은 6개');
select lives_ok($$select public.reorder_categories(array(
    select id from public.categories order by case name when '기타' then 0 when '해외여행' then 9 else 1 end, sort_order))$$,
  'CAT-02: 순서 변경');
select results_eq($$select name, sort_order from public.categories order by sort_order$$,
  $$values ('기타'::text, 0), ('데이트', 1), ('커리어', 2), ('경제', 3), ('취미', 4), ('해외여행', 5)$$,
  'CAT-02: 보낸 순서대로 0부터 다시 매긴다');
select throws_like($$select public.reorder_categories(array(select id from public.categories where name <> '기타'))$$,
  '%CATEGORY_CHANGED%', 'CAT-02: 목록이 빠지면(그 사이 다른 기기에서 추가됨) 거부');
select throws_like($$select public.reorder_categories(array(select id from public.categories) ||
    (select id from public.categories where name = '기타'))$$,
  '%CATEGORY_CHANGED%', 'CAT-02: 같은 id 중복이면 거부');

-- 남의 카테고리 id를 섞어도 거부, 내 순서는 그대로
reset role;
select id as b_cat from public.categories where user_id = 'bbbbbbbb-0000-0000-0000-0000000000d2' limit 1 \gset
set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-0000000000d1","role":"authenticated"}';
select throws_like(format($$select public.reorder_categories(array(select id from public.categories order by sort_order) || %L::uuid)$$, :'b_cat'),
  '%CATEGORY_CHANGED%', 'RLS: 남의 카테고리 id를 섞으면 거부');

-- 카테고리를 모두 지운 사용자가 새로 만들면 순서는 0부터 (coalesce 경계)
delete from public.categories;
select lives_ok($$insert into public.categories (user_id, name) values ('aaaaaaaa-0000-0000-0000-0000000000d1', '처음')$$,
  'CAT-02: 0개에서 추가');
select is((select sort_order from public.categories where name = '처음'), 0, 'CAT-02 경계: 0개에서 추가하면 순서 0');

select * from finish();
rollback;
