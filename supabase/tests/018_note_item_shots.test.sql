-- 공유 노트 스크린샷 (2026-12-03 결정: PRD 15장 이슈 4 허용, RULE-06·NOTE-05 변경)
-- 기대값: 노트 멤버만 보기, 항목을 담은 본인만 올리기, 항목당 10장(SHOT-01과 같음), 경로 {note_id}/{note_item_id}/{shot_id}.jpg,
--         비공개 버킷 note-shots, 항목 빼기·계정 삭제 시 함께 정리(AUTH-04: 지울 파일 경로를 돌려줌)
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (id, email) values
  ('d0000000-0000-0000-0000-0000000000a1', 'ns-a@test.local'),
  ('d0000000-0000-0000-0000-0000000000b2', 'ns-b@test.local'),
  ('d0000000-0000-0000-0000-0000000000c3', 'ns-c@test.local');
insert into public.profiles (id, display_name, avatar_color) values
  ('d0000000-0000-0000-0000-0000000000a1', '소유자A', '#208AEF'),
  ('d0000000-0000-0000-0000-0000000000b2', '멤버B', '#E5484D'),
  ('d0000000-0000-0000-0000-0000000000c3', '외부인C', '#30A46C');
-- 노트 N(A 소유, B 멤버), A가 담은 항목 I1, B가 담은 항목 I2
insert into public.notes (id, owner_id, title) values ('d1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-0000000000a1', '스크린샷 노트');
insert into public.note_members (note_id, user_id, role) values ('d1000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-0000000000b2', 'member');
insert into public.note_items (id, note_id, title, added_by) values
  ('d2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'A가 담은 것', 'd0000000-0000-0000-0000-0000000000a1'),
  ('d2000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000001', 'B가 담은 것', 'd0000000-0000-0000-0000-0000000000b2');

select is((select public from storage.buckets where id = 'note-shots'), false, 'RULE-06: note-shots 버킷은 비공개');

-- ── A: 자기가 담은 항목에 올리기
set local role authenticated;
set local request.jwt.claims to '{"sub":"d0000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$insert into public.note_item_shots (id, note_item_id, note_id, storage_path) values
  ('d3000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001',
   'd1000000-0000-0000-0000-000000000001/d2000000-0000-0000-0000-000000000001/d3000000-0000-0000-0000-000000000001.jpg')$$,
  '담은 본인은 자기 항목에 스크린샷 행을 추가한다');
select lives_ok($$insert into storage.objects (bucket_id, name) values
  ('note-shots', 'd1000000-0000-0000-0000-000000000001/d2000000-0000-0000-0000-000000000001/d3000000-0000-0000-0000-000000000001.jpg')$$,
  '담은 본인은 노트 경로에 파일을 올린다');
select throws_ok($$insert into public.note_item_shots (id, note_item_id, note_id, storage_path) values
  ('d3000000-0000-0000-0000-000000000009', 'd2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001', 'elsewhere/x.jpg')$$,
  '23514', null, '경로가 {note_id}/{note_item_id}/{shot_id}.jpg가 아니면 거부');
select throws_ok($$insert into public.note_item_shots (id, note_item_id, note_id, storage_path) values
  ('d3000000-0000-0000-0000-000000000008', 'd2000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000001',
   'd1000000-0000-0000-0000-000000000001/d2000000-0000-0000-0000-000000000002/d3000000-0000-0000-0000-000000000008.jpg')$$,
  '42501', null, '남(B)이 담은 항목에는 스크린샷을 붙일 수 없다');
select throws_ok($$insert into storage.objects (bucket_id, name) values
  ('note-shots', 'd1000000-0000-0000-0000-000000000001/d2000000-0000-0000-0000-000000000002/x.jpg')$$,
  '42501', null, '남이 담은 항목 경로에는 파일을 올릴 수 없다');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('note-shots', 'not-a-uuid/also-not/x.jpg')$$,
  '42501', null, '폴더가 uuid가 아닌 경로는 거부 (오류 500이 아니라 권한 거부)');

-- 경계: 10장까지 (1장 있음 → 9장 더 = 10장, 11장째 거부)
select lives_ok($$insert into public.note_item_shots (id, note_item_id, note_id, storage_path, sort_order)
  select x.id, 'd2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001',
         'd1000000-0000-0000-0000-000000000001/d2000000-0000-0000-0000-000000000001/' || x.id || '.jpg', g
  from generate_series(1, 9) g, lateral (select ('d3000000-0000-0000-0000-0000000001' || lpad(g::text, 2, '0'))::uuid as id) x$$,
  'SHOT-01 경계: 항목당 10장까지');
select throws_ok($$insert into public.note_item_shots (id, note_item_id, note_id, storage_path) values
  ('d3000000-0000-0000-0000-000000000099', 'd2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000001',
   'd1000000-0000-0000-0000-000000000001/d2000000-0000-0000-0000-000000000001/d3000000-0000-0000-0000-000000000099.jpg')$$,
  '23514', null, 'SHOT-01 경계: 11장째는 거부');
select throws_ok($$update public.note_item_shots set sort_order = 5$$, '42501', null, '수정 권한 없음');

-- ── B(멤버): 보기 가능, 남의 항목 파일 올리기 불가
set local request.jwt.claims to '{"sub":"d0000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select count(*) from public.note_item_shots where note_id = 'd1000000-0000-0000-0000-000000000001'), 10::bigint, '멤버는 노트 스크린샷을 본다');
select is((select count(*) from storage.objects where bucket_id = 'note-shots' and name like 'd1000000-0000-0000-0000-000000000001/%'), 1::bigint, '멤버는 노트 스크린샷 파일을 본다 (서명 URL 발급 가능)');
select lives_ok($$insert into public.note_item_shots (id, note_item_id, note_id, storage_path) values
  ('d3000000-0000-0000-0000-000000000201', 'd2000000-0000-0000-0000-000000000002', 'd1000000-0000-0000-0000-000000000001',
   'd1000000-0000-0000-0000-000000000001/d2000000-0000-0000-0000-000000000002/d3000000-0000-0000-0000-000000000201.jpg')$$,
  '멤버 B도 자기가 담은 항목에는 붙인다');

-- ── C(외부인): 아무것도 못 본다
set local request.jwt.claims to '{"sub":"d0000000-0000-0000-0000-0000000000c3","role":"authenticated"}';
select is_empty($$select 1 from public.note_item_shots$$, '외부인은 노트 스크린샷 행을 볼 수 없다');
select is((select count(*) from storage.objects where bucket_id = 'note-shots'), 0::bigint, '외부인은 노트 스크린샷 파일을 볼 수 없다');
select throws_ok($$insert into storage.objects (bucket_id, name) values
  ('note-shots', 'd1000000-0000-0000-0000-000000000001/d2000000-0000-0000-0000-000000000001/evil.jpg')$$,
  '42501', null, '외부인은 노트 경로에 올릴 수 없다');

-- ── 삭제 정책(Storage API 경로와 같이 allow_delete_query를 켠 뒤 RLS만 본다): 외부인 불가, 멤버는 항목 빼기 때 지울 수 있다
set local storage.allow_delete_query = 'true';
delete from storage.objects where bucket_id = 'note-shots' and name like 'd1000000-0000-0000-0000-000000000001/%';
reset role;
select is((select count(*) from storage.objects where bucket_id = 'note-shots' and name like 'd1000000-0000-0000-0000-000000000001/%'), 1::bigint, '외부인은 노트 스크린샷 파일을 지울 수 없다');

-- ── 계정 삭제(AUTH-04): B가 담은 항목의 스크린샷 경로를 돌려준다 (A의 항목 것은 남는다)
select is(public.prepare_account_deletion('d0000000-0000-0000-0000-0000000000b2') -> 'note_shot_paths',
  '["d1000000-0000-0000-0000-000000000001/d2000000-0000-0000-0000-000000000002/d3000000-0000-0000-0000-000000000201.jpg"]'::jsonb,
  'AUTH-04: 지워질 항목의 노트 스크린샷 경로를 돌려준다 (Edge Function이 파일 삭제)');
select is((select count(*) from public.note_item_shots where note_item_id = 'd2000000-0000-0000-0000-000000000002'), 0::bigint,
  'AUTH-04: 항목과 함께 스크린샷 행도 지워진다');

-- ── 항목 빼기(NOTE-07)·노트 삭제 → 행 연쇄 삭제
delete from public.note_items where id = 'd2000000-0000-0000-0000-000000000001';
select is((select count(*) from public.note_item_shots where note_id = 'd1000000-0000-0000-0000-000000000001'), 0::bigint, 'NOTE-07: 항목을 빼면 스크린샷 행도 지워진다');

-- 다른 멤버가 없는 노트를 가진 소유자 계정 삭제 → 그 노트의 모든 스크린샷 경로
insert into public.note_items (id, note_id, title, added_by) values
  ('d2000000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000001', '남은 것', 'd0000000-0000-0000-0000-0000000000a1');
insert into public.note_item_shots (id, note_item_id, note_id, storage_path, added_by) values
  ('d3000000-0000-0000-0000-000000000301', 'd2000000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000001',
   'd1000000-0000-0000-0000-000000000001/d2000000-0000-0000-0000-000000000003/d3000000-0000-0000-0000-000000000301.jpg',
   'd0000000-0000-0000-0000-0000000000a1');
delete from public.note_members where note_id = 'd1000000-0000-0000-0000-000000000001' and user_id = 'd0000000-0000-0000-0000-0000000000b2';
select is(jsonb_array_length(public.prepare_account_deletion('d0000000-0000-0000-0000-0000000000a1') -> 'note_shot_paths'), 1,
  'AUTH-04: 통째로 지워질 노트의 스크린샷 경로도 돌려준다');

select * from finish();
rollback;
