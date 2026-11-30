-- SHOT-03 / RULE-06: shots 버킷은 비공개, 경로 {user_id}/... 본인만 접근
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.local');
insert into storage.objects (bucket_id, name) values
  ('shots', 'aaaaaaaa-0000-0000-0000-000000000001/11111111-0000-0000-0000-000000000001/s1.jpg');

select is((select public from storage.buckets where id = 'shots'), false, 'RULE-06: shots 버킷은 비공개');

set local role authenticated;
set local request.jwt.claims to '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}';
select is((select count(*) from storage.objects where bucket_id = 'shots'), 0::bigint, 'SHOT-03: 타인 스크린샷 파일 조회 불가');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('shots', 'aaaaaaaa-0000-0000-0000-000000000001/x/evil.jpg')$$,
  '42501', null, 'SHOT-03: 타인 경로에 업로드 불가');
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values ('shots', 'bbbbbbbb-0000-0000-0000-000000000002/x/mine.jpg')$$,
  'SHOT-03: 본인 경로에 업로드 가능');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('shots', 'x/bbbbbbbb-0000-0000-0000-000000000002/mine.jpg')$$,
  '42501', null, 'SHOT-03: 사용자 id가 첫 폴더가 아니면 업로드 불가');
delete from storage.objects where name like 'aaaaaaaa-%';
reset role;
select is((select count(*) from storage.objects where name like 'aaaaaaaa-%'), 1::bigint, 'SHOT-03: 타인 스크린샷 파일 삭제 불가');

set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}';
select is((select count(*) from storage.objects where bucket_id = 'shots'), 1::bigint, 'SHOT-03: 본인 파일만 보인다');
reset role;

select * from finish();
rollback;
