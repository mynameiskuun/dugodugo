-- M5 스크린샷: SHOT-01 "아이템당 0~10장", SHOT-03 "비공개 버킷, 본인 외 접근 불가", SHOT-04 "이미지 추가·삭제마다 해당 아이템 ocr_text 재계산",
-- PRD 8장 Storage 경로 {user_id}/{item_id}/{shot_id}.jpg, RLS "item_shots: 본인 아이템만"
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-0000000000a5', 'shot-a@test.local'),
  ('bbbbbbbb-0000-0000-0000-0000000000b5', 'shot-b@test.local');
insert into public.profiles (id, display_name, avatar_color) values
  ('aaaaaaaa-0000-0000-0000-0000000000a5', '사용자A', '#208AEF'),
  ('bbbbbbbb-0000-0000-0000-0000000000b5', '사용자B', '#E5484D');

set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a5","role":"authenticated"}';

insert into public.items (id, url, platform, is_closed) values
  ('a5000000-0000-0000-0000-000000000001', 'https://www.instagram.com/reel/C9xR2mKp7Ab/', 'instagram', true),
  ('a5000000-0000-0000-0000-000000000002', null, null, false);

-- 경로: {user_id}/{item_id}/{shot_id}.jpg
select lives_ok(
  $$insert into public.item_shots (id, item_id, storage_path, sort_order, ocr_text) values
    ('5a000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001',
     'aaaaaaaa-0000-0000-0000-0000000000a5/a5000000-0000-0000-0000-000000000001/5a000000-0000-0000-0000-000000000001.jpg', 0, '성수 카페 소금빵')$$,
  'SHOT-03: 정해진 경로의 스크린샷 행을 추가할 수 있다');
select throws_like(
  $$insert into public.item_shots (id, item_id, storage_path, sort_order) values
    ('5a000000-0000-0000-0000-000000000009', 'a5000000-0000-0000-0000-000000000001',
     'bbbbbbbb-0000-0000-0000-0000000000b5/x/y.jpg', 1)$$,
  '%SHOT_PATH_MISMATCH%',
  'PRD 8장: 다른 사용자 폴더를 가리키는 경로는 거부');
select throws_like(
  $$insert into public.item_shots (id, item_id, storage_path, sort_order) values
    ('5a000000-0000-0000-0000-000000000009', 'a5000000-0000-0000-0000-000000000001',
     'aaaaaaaa-0000-0000-0000-0000000000a5/a5000000-0000-0000-0000-000000000002/5a000000-0000-0000-0000-000000000009.jpg', 1)$$,
  '%SHOT_PATH_MISMATCH%',
  'PRD 8장: 다른 아이템 폴더를 가리키는 경로는 거부');
select throws_like(
  $$insert into public.item_shots (id, item_id, storage_path, sort_order) values
    ('5a000000-0000-0000-0000-000000000009', 'a5000000-0000-0000-0000-000000000001',
     'aaaaaaaa-0000-0000-0000-0000000000a5/a5000000-0000-0000-0000-000000000001/5a000000-0000-0000-0000-000000000001.jpg', 1)$$,
  '%SHOT_PATH_MISMATCH%',
  'PRD 8장: 폴더가 맞아도 파일 이름이 이 장의 id가 아니면 거부 (두 행이 한 파일을 가리켜 함께 지워지는 것 방지)');
select throws_like(
  $$update public.item_shots set storage_path = 'aaaaaaaa-0000-0000-0000-0000000000a5/other.jpg'
    where id = '5a000000-0000-0000-0000-000000000001'$$,
  '%SHOT_PATH_MISMATCH%',
  'PRD 8장: 경로를 다른 파일로 바꿀 수 없다');

-- SHOT-04 합본
select is((select ocr_text from public.items where id = 'a5000000-0000-0000-0000-000000000001'), '성수 카페 소금빵',
  'SHOT-04: 첫 장 추가 → 아이템 ocr_text = 그 장의 글자');

insert into public.item_shots (id, item_id, storage_path, sort_order, ocr_text) values
  ('5a000000-0000-0000-0000-000000000002', 'a5000000-0000-0000-0000-000000000001',
   'aaaaaaaa-0000-0000-0000-0000000000a5/a5000000-0000-0000-0000-000000000001/5a000000-0000-0000-0000-000000000002.jpg', 1, null);
select is((select ocr_text from public.items where id = 'a5000000-0000-0000-0000-000000000001'), '성수 카페 소금빵',
  'SHOT-04: OCR 전(글자 없음)인 장은 합본에 빈 줄을 만들지 않는다');

update public.item_shots set ocr_text = '  영업시간 11:00~20:00  ' where id = '5a000000-0000-0000-0000-000000000002';
select is((select ocr_text from public.items where id = 'a5000000-0000-0000-0000-000000000001'), E'성수 카페 소금빵\n영업시간 11:00~20:00',
  'SHOT-04: OCR 결과 도착 → 장 순서대로 줄바꿈으로 합친다 (앞뒤 공백 제거)');

update public.item_shots set sort_order = 5 where id = '5a000000-0000-0000-0000-000000000001';
select is((select ocr_text from public.items where id = 'a5000000-0000-0000-0000-000000000001'), E'영업시간 11:00~20:00\n성수 카페 소금빵',
  'SHOT-04: 순서를 바꾸면 합본 순서도 바뀐다');

delete from public.item_shots where id = '5a000000-0000-0000-0000-000000000002';
select is((select ocr_text from public.items where id = 'a5000000-0000-0000-0000-000000000001'), '성수 카페 소금빵',
  'SHOT-04: 장 삭제 → 그 장의 글자가 합본에서 빠진다');

delete from public.item_shots where id = '5a000000-0000-0000-0000-000000000001';
select is((select ocr_text from public.items where id = 'a5000000-0000-0000-0000-000000000001'), null,
  'SHOT-04: 마지막 장 삭제 → ocr_text는 null');

select is((select status from public.items where id = 'a5000000-0000-0000-0000-000000000001'), 'pending',
  'SHOT-04·ITEM-02: OCR 글자는 제목이 아니다 (pending 유지)');

-- SHOT-01: 10장까지
insert into public.item_shots (id, item_id, storage_path, sort_order)
select g.id, 'a5000000-0000-0000-0000-000000000002',
       'aaaaaaaa-0000-0000-0000-0000000000a5/a5000000-0000-0000-0000-000000000002/' || g.id || '.jpg', g.n
from (select n, ('5b000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid as id from generate_series(1, 10) n) g;
select is((select count(*) from public.item_shots where item_id = 'a5000000-0000-0000-0000-000000000002'), 10::bigint,
  'SHOT-01 경계: 10장까지 추가된다');
select throws_like(
  $$insert into public.item_shots (id, item_id, storage_path, sort_order) values
    ('5b000000-0000-0000-0000-000000000011', 'a5000000-0000-0000-0000-000000000002',
     'aaaaaaaa-0000-0000-0000-0000000000a5/a5000000-0000-0000-0000-000000000002/5b000000-0000-0000-0000-000000000011.jpg', 11)$$,
  '%SHOT_LIMIT%',
  'SHOT-01 경계: 11번째 장은 거부');
delete from public.item_shots where id = '5b000000-0000-0000-0000-000000000010';
select lives_ok(
  $$insert into public.item_shots (id, item_id, storage_path, sort_order) values
    ('5b000000-0000-0000-0000-000000000011', 'a5000000-0000-0000-0000-000000000002',
     'aaaaaaaa-0000-0000-0000-0000000000a5/a5000000-0000-0000-0000-000000000002/5b000000-0000-0000-0000-000000000011.jpg', 11)$$,
  'SHOT-01: 한 장 지우면 다시 추가할 수 있다');

-- RLS: 다른 사용자
set local request.jwt.claims to '{"sub":"bbbbbbbb-0000-0000-0000-0000000000b5","role":"authenticated"}';
select is((select count(*) from public.item_shots), 0::bigint, 'RLS: 다른 사용자의 스크린샷 행은 보이지 않는다');
select throws_ok(
  $$insert into public.item_shots (id, item_id, storage_path, sort_order) values
    ('5c000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000002',
     'aaaaaaaa-0000-0000-0000-0000000000a5/a5000000-0000-0000-0000-000000000002/5c000000-0000-0000-0000-000000000001.jpg', 0)$$,
  '42501', null,
  'RLS: 다른 사용자 아이템에 스크린샷을 붙일 수 없다 (권한 오류)');
update public.item_shots set ocr_text = '남이 바꾼 글자' where item_id = 'a5000000-0000-0000-0000-000000000002';
reset role;
select is((select count(*) from public.item_shots where ocr_text = '남이 바꾼 글자'), 0::bigint,
  'RLS: 다른 사용자는 내 스크린샷 OCR 글자를 바꾸지 못한다');

-- 버킷 제한 (SHOT-03)
select is((select allowed_mime_types from storage.buckets where id = 'shots'), array['image/jpeg'],
  'SHOT-03: shots 버킷은 JPEG만 받는다 (앱이 JPEG 80%로 변환해 올림)');
select is((select file_size_limit from storage.buckets where id = 'shots'), 3145728::bigint,
  'SHOT-03: 장당 3MB 이하');

select * from finish();
rollback;
