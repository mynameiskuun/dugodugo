-- SHARE-09 이미 저장한 URL 재공유 (PRD 7.2, 8장 "(user_id, url) — unique 아님. [그래도 저장] 시 별도 아이템 생성")
-- 중복은 앱의 안내일 뿐 DB가 막지 않아야 한다. 조회는 RLS로 내 것만.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-0000000000a9', 'share-a@test.local'),
  ('bbbbbbbb-0000-0000-0000-0000000000b9', 'share-b@test.local');
insert into public.profiles (id, display_name, avatar_color) values
  ('aaaaaaaa-0000-0000-0000-0000000000a9', '사용자A', '#208AEF'),
  ('bbbbbbbb-0000-0000-0000-0000000000b9', '사용자B', '#E5484D');

set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a9","role":"authenticated"}';

select lives_ok(
  $$insert into public.items (id, url, platform, is_closed)
    values ('99999999-0000-0000-0000-000000000001', 'https://www.instagram.com/reel/C9xR2mKp7Ab/', 'instagram', true)$$,
  'SHARE-06: 공유 수신 즉시 제목 없이 저장된다');
select is((select status from public.items where id = '99999999-0000-0000-0000-000000000001'), 'pending',
  'ITEM-02: 제목 없이 저장한 공유 아이템은 pending');
select lives_ok(
  $$insert into public.items (id, url, platform, is_closed)
    values ('99999999-0000-0000-0000-000000000002', 'https://www.instagram.com/reel/C9xR2mKp7Ab/', 'instagram', true)$$,
  'SHARE-09 [그래도 저장]: 같은 사용자가 같은 정규화 URL을 한 번 더 저장할 수 있다 (unique 아님)');

-- 다른 사용자가 같은 URL을 조회하면 A의 항목은 보이지 않는다 → A의 저장이 B의 중복 안내를 띄우지 않는다
set local request.jwt.claims to '{"sub":"bbbbbbbb-0000-0000-0000-0000000000b9","role":"authenticated"}';
select is((select count(*) from public.items where url = 'https://www.instagram.com/reel/C9xR2mKp7Ab/'), 0::bigint,
  'SHARE-09: 다른 사람의 같은 링크는 중복 조회에 나오지 않는다 (RLS)');

set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a9","role":"authenticated"}';
select is((select count(*) from public.items where url = 'https://www.instagram.com/reel/C9xR2mKp7Ab/'), 2::bigint,
  'SHARE-09: 내 것은 같은 링크 2건 모두 조회된다');

select * from finish();
rollback;
