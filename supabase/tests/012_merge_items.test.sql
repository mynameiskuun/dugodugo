-- CLIP-03 merge_items (PRD 9장): "트랜잭션. 스크린샷 레코드 이동, 메모 ' / ' 결합, 카테고리 비어 있으면 승계"
-- + 링크 아이템 제목이 비었으면 스크린샷 아이템 제목 승계(2026-12-01 결정), "[아니요]는 그 쌍에 대해 다시 묻지 않음"(dismissed_merges)
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-0000000000c1', 'merge-a@test.local'),
  ('bbbbbbbb-0000-0000-0000-0000000000c2', 'merge-b@test.local');
insert into public.profiles (id, display_name, avatar_color) values
  ('aaaaaaaa-0000-0000-0000-0000000000c1', '사용자A', '#208AEF'),
  ('bbbbbbbb-0000-0000-0000-0000000000c2', '사용자B', '#E5484D');

set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-0000000000c1","role":"authenticated"}';

-- A의 기본 카테고리 하나 (프로필 생성 시 자동 생성)
select id as cafe from public.categories where name = '맛집' limit 1 \gset

-- 링크 아이템 L(제목 없음, 메모 있음, 카테고리 없음, 스크린샷 1장) / 스크린샷 아이템 S(제목·메모·카테고리, 스크린샷 2장)
insert into public.items (id, url, platform, is_closed, memo) values
  ('c1000000-0000-0000-0000-00000000000a', 'https://www.instagram.com/reel/C9xR2mKp7Ab/', 'instagram', true, '링크 메모');
insert into public.items (id, url, title, memo, category_id) values
  ('c1000000-0000-0000-0000-00000000000b', null, '성수 소금빵 카페', '스크린샷 메모', :'cafe');
insert into public.item_shots (id, item_id, storage_path, sort_order, ocr_text) values
  ('c1500000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-00000000000a',
   'aaaaaaaa-0000-0000-0000-0000000000c1/c1000000-0000-0000-0000-00000000000a/c1500000-0000-0000-0000-000000000001.jpg', 0, '링크 장'),
  ('c1500000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-00000000000b',
   'aaaaaaaa-0000-0000-0000-0000000000c1/c1000000-0000-0000-0000-00000000000b/c1500000-0000-0000-0000-000000000002.jpg', 3, '둘째'),
  ('c1500000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-00000000000b',
   'aaaaaaaa-0000-0000-0000-0000000000c1/c1000000-0000-0000-0000-00000000000b/c1500000-0000-0000-0000-000000000003.jpg', 1, '첫째');
insert into public.dismissed_merges (user_id, link_item_id, shot_item_id) values
  ('aaaaaaaa-0000-0000-0000-0000000000c1', 'c1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-00000000000b');

-- ── 실패 경로 (아무것도 바뀌지 않아야 한다)
select throws_like($$select public.merge_items('c1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-00000000000a', (select coalesce(array_agg(x.id), '{}') from public.item_shots x where x.item_id = 'c1000000-0000-0000-0000-00000000000a'))$$,
  '%MERGE_SAME_ITEM%', 'CLIP-03: 같은 아이템끼리는 합칠 수 없다');
select throws_like($$select public.merge_items('c1000000-0000-0000-0000-00000000000b', 'c1000000-0000-0000-0000-00000000000a', (select coalesce(array_agg(x.id), '{}') from public.item_shots x where x.item_id = 'c1000000-0000-0000-0000-00000000000a'))$$,
  '%MERGE_NOT_LINK_ITEM%', 'CLIP-03: 링크 자리에 링크 없는 아이템을 주면 거부 (순서 뒤바뀜)');
select throws_like($$select public.merge_items('c1000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', (select coalesce(array_agg(x.id), '{}') from public.item_shots x where x.item_id = '00000000-0000-0000-0000-000000000000'))$$,
  '%MERGE_NOT_FOUND%', 'CLIP-03: 없는 아이템이면 거부');

-- ── 다른 사용자: 내 아이템이 보이지 않아 합칠 수 없다 (RLS)
set local request.jwt.claims to '{"sub":"bbbbbbbb-0000-0000-0000-0000000000c2","role":"authenticated"}';
select throws_like($$select public.merge_items('c1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-00000000000b', (select coalesce(array_agg(x.id), '{}') from public.item_shots x where x.item_id = 'c1000000-0000-0000-0000-00000000000b'))$$,
  '%MERGE_NOT_FOUND%', 'RLS: 다른 사용자는 내 아이템을 합칠 수 없다');
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-0000000000c1","role":"authenticated"}';
select is((select count(*) from public.items where id = 'c1000000-0000-0000-0000-00000000000b'), 1::bigint,
  'RLS: 거부된 병합은 아무것도 지우지 않는다');

-- ── 성공
select lives_ok($$select public.merge_items('c1000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-00000000000b', (select coalesce(array_agg(x.id), '{}') from public.item_shots x where x.item_id = 'c1000000-0000-0000-0000-00000000000b'))$$,
  'CLIP-03: 링크 아이템 + 스크린샷 아이템 병합');

select is((select count(*) from public.items where id = 'c1000000-0000-0000-0000-00000000000b'), 0::bigint,
  'CLIP-03: 스크린샷 아이템은 지워진다');
select is((select count(*) from public.item_shots where item_id = 'c1000000-0000-0000-0000-00000000000a'), 3::bigint,
  'CLIP-03: 스크린샷 레코드가 링크 아이템으로 옮겨진다 (1 + 2장)');
select results_eq(
  $$select id::text, sort_order from public.item_shots where item_id = 'c1000000-0000-0000-0000-00000000000a' order by sort_order$$,
  $$values ('c1500000-0000-0000-0000-000000000001', 0), ('c1500000-0000-0000-0000-000000000003', 1), ('c1500000-0000-0000-0000-000000000002', 2)$$,
  'CLIP-03: 옮긴 장은 링크 아이템의 마지막 장 뒤에, 원래 순서대로');
select is((select storage_path from public.item_shots where id = 'c1500000-0000-0000-0000-000000000002'),
  'aaaaaaaa-0000-0000-0000-0000000000c1/c1000000-0000-0000-0000-00000000000a/c1500000-0000-0000-0000-000000000002.jpg',
  'PRD 8장: 옮긴 장의 경로가 링크 아이템 폴더로 바뀐다 (앱이 파일을 먼저 복사)');
select is((select memo from public.items where id = 'c1000000-0000-0000-0000-00000000000a'), '링크 메모 / 스크린샷 메모',
  $$CLIP-03: 메모는 ' / '로 결합$$);
select is((select category_id from public.items where id = 'c1000000-0000-0000-0000-00000000000a'), :'cafe'::uuid,
  'CLIP-03: 링크 아이템 카테고리가 비어 있으면 승계');
select is((select title from public.items where id = 'c1000000-0000-0000-0000-00000000000a'), '성수 소금빵 카페',
  '결정(2026-12-01): 링크 아이템 제목이 비어 있으면 스크린샷 아이템 제목 승계');
select is((select status from public.items where id = 'c1000000-0000-0000-0000-00000000000a'), 'ready',
  'ITEM-02: 제목을 승계하면 ready');
select is((select ocr_text from public.items where id = 'c1000000-0000-0000-0000-00000000000a'), E'링크 장\n첫째\n둘째',
  'SHOT-04: 합친 아이템의 OCR 합본이 장 순서대로 다시 계산된다');
select is((select count(*) from public.dismissed_merges), 0::bigint,
  'CLIP-03: 지워진 아이템의 병합 거절 기록도 함께 사라진다');
select is((select url from public.items where id = 'c1000000-0000-0000-0000-00000000000a'), 'https://www.instagram.com/reel/C9xR2mKp7Ab/',
  'CLIP-03: 링크는 그대로');

-- ── 링크 아이템에 이미 제목·카테고리가 있으면 유지, 메모 한쪽만 있으면 그대로, 500자 경계
insert into public.items (id, url, platform, title, category_id) values
  ('c1000000-0000-0000-0000-00000000000c', 'https://www.youtube.com/watch?v=a', 'youtube', '원래 제목', null);
insert into public.items (id, url, title, memo) values
  ('c1000000-0000-0000-0000-00000000000d', null, '버려질 제목', repeat('가', 499));
select public.merge_items('c1000000-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-00000000000d', (select coalesce(array_agg(x.id), '{}') from public.item_shots x where x.item_id = 'c1000000-0000-0000-0000-00000000000d'));
select is((select title from public.items where id = 'c1000000-0000-0000-0000-00000000000c'), '원래 제목',
  'CLIP-03: 링크 아이템에 제목이 있으면 그대로 둔다');
select is((select memo from public.items where id = 'c1000000-0000-0000-0000-00000000000c'), repeat('가', 499),
  'CLIP-03: 한쪽에만 메모가 있으면 구분자 없이 그 메모');

insert into public.items (id, url, platform, memo) values
  ('c1000000-0000-0000-0000-00000000000e', 'https://www.youtube.com/watch?v=b', 'youtube', repeat('가', 300));
insert into public.items (id, url, memo) values
  ('c1000000-0000-0000-0000-00000000000f', null, repeat('나', 300));
select public.merge_items('c1000000-0000-0000-0000-00000000000e', 'c1000000-0000-0000-0000-00000000000f', (select coalesce(array_agg(x.id), '{}') from public.item_shots x where x.item_id = 'c1000000-0000-0000-0000-00000000000f'));
select is((select char_length(memo) from public.items where id = 'c1000000-0000-0000-0000-00000000000e'), 500,
  'ITEM-01 경계: 결합한 메모는 500자에서 자른다 (저장 실패 없음)');

-- ── SHOT-01: 합쳐서 10장을 넘으면 거부, 아무것도 바뀌지 않음
insert into public.items (id, url, platform) values ('c1000000-0000-0000-0000-000000000010', 'https://www.youtube.com/watch?v=c', 'youtube');
insert into public.items (id, url) values ('c1000000-0000-0000-0000-000000000011', null);
insert into public.item_shots (id, item_id, storage_path, sort_order)
select g.id, case when g.n <= 6 then 'c1000000-0000-0000-0000-000000000010'::uuid else 'c1000000-0000-0000-0000-000000000011'::uuid end,
       'aaaaaaaa-0000-0000-0000-0000000000c1/' || (case when g.n <= 6 then 'c1000000-0000-0000-0000-000000000010' else 'c1000000-0000-0000-0000-000000000011' end) || '/' || g.id || '.jpg', g.n
from (select n, ('c1600000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid as id from generate_series(1, 11) n) g;
select throws_like($$select public.merge_items('c1000000-0000-0000-0000-000000000010', 'c1000000-0000-0000-0000-000000000011', (select coalesce(array_agg(x.id), '{}') from public.item_shots x where x.item_id = 'c1000000-0000-0000-0000-000000000011'))$$,
  '%SHOT_LIMIT%', 'SHOT-01 경계: 6장 + 5장 = 11장이면 병합 거부');
select is((select count(*) from public.item_shots where item_id = 'c1000000-0000-0000-0000-000000000011'), 5::bigint,
  'SHOT-01: 거부된 병합은 장을 옮기지 않는다 (트랜잭션)');
delete from public.item_shots where id = 'c1600000-0000-0000-0000-000000000011';
select lives_ok($$select public.merge_items('c1000000-0000-0000-0000-000000000010', 'c1000000-0000-0000-0000-000000000011', (select coalesce(array_agg(x.id), '{}') from public.item_shots x where x.item_id = 'c1000000-0000-0000-0000-000000000011'))$$,
  'SHOT-01 경계: 6장 + 4장 = 10장이면 병합된다');

-- ── 스크린샷 자리에 링크 있는 아이템 → 거부 (두 번째 링크를 잃지 않게), 둘 다 그대로
insert into public.items (id, url, platform) values
  ('c1000000-0000-0000-0000-000000000020', 'https://www.youtube.com/watch?v=l1', 'youtube'),
  ('c1000000-0000-0000-0000-000000000021', 'https://www.youtube.com/watch?v=l2', 'youtube');
select throws_like($$select public.merge_items('c1000000-0000-0000-0000-000000000020', 'c1000000-0000-0000-0000-000000000021', '{}')$$,
  '%MERGE_NOT_SHOT_ITEM%', 'CLIP-03: 스크린샷 자리에 링크 있는 아이템이면 거부');
select is((select count(*) from public.items where id in ('c1000000-0000-0000-0000-000000000020', 'c1000000-0000-0000-0000-000000000021')), 2::bigint,
  'CLIP-03: 거부되면 두 링크 아이템 모두 그대로');

-- ── 링크 아이템에 카테고리가 있으면 유지 (비었을 때만 승계)
select id as travel from public.categories where name = '여행' limit 1 \gset
insert into public.items (id, url, platform, category_id) values ('c1000000-0000-0000-0000-000000000030', 'https://www.youtube.com/watch?v=k', 'youtube', :'cafe');
insert into public.items (id, url, category_id) values ('c1000000-0000-0000-0000-000000000031', null, :'travel');
select public.merge_items('c1000000-0000-0000-0000-000000000030', 'c1000000-0000-0000-0000-000000000031', '{}');
select is((select category_id from public.items where id = 'c1000000-0000-0000-0000-000000000030'), :'cafe'::uuid,
  'CLIP-03: 링크 아이템에 카테고리가 있으면 그대로 (스크린샷 쪽 카테고리로 바꾸지 않음)');

-- ── 앱이 복사한 장 목록과 서버의 장이 다르면 거부 (그 사이 다른 기기가 장을 추가)
insert into public.items (id, url, platform) values ('c1000000-0000-0000-0000-000000000040', 'https://www.youtube.com/watch?v=m', 'youtube');
insert into public.items (id, url) values ('c1000000-0000-0000-0000-000000000041', null);
insert into public.item_shots (id, item_id, storage_path, sort_order) values
  ('c1700000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000041',
   'aaaaaaaa-0000-0000-0000-0000000000c1/c1000000-0000-0000-0000-000000000041/c1700000-0000-0000-0000-000000000001.jpg', 0),
  ('c1700000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000041',
   'aaaaaaaa-0000-0000-0000-0000000000c1/c1000000-0000-0000-0000-000000000041/c1700000-0000-0000-0000-000000000002.jpg', 1);
select throws_like(
  $$select public.merge_items('c1000000-0000-0000-0000-000000000040', 'c1000000-0000-0000-0000-000000000041', array['c1700000-0000-0000-0000-000000000001']::uuid[])$$,
  '%MERGE_CHANGED%', 'CLIP-03: 복사하지 않은 장이 있으면 거부 (옛 폴더 삭제로 그 장을 잃지 않게)');
select is((select count(*) from public.item_shots where item_id = 'c1000000-0000-0000-0000-000000000041'), 2::bigint,
  'CLIP-03: 거부되면 장이 옮겨지지 않는다');

-- ── 결함 회귀(20261202110000): OCR 합본 트리거는 security definer + search_path 고정 (Auth 역할의 계정 삭제 연쇄에서도 동작)
select ok((select prosecdef and proconfig @> array['search_path=""'] from pg_proc where proname = 'item_shots_sync_ocr'),
  'AUTH-04 전제: item_shots_sync_ocr는 security definer, search_path 고정');

-- ── 권한: anon은 실행 불가
reset role;
select ok(not has_function_privilege('anon', 'public.merge_items(uuid, uuid, uuid[])', 'EXECUTE'), 'GRANT: anon은 merge_items 실행 불가');

select * from finish();
rollback;
