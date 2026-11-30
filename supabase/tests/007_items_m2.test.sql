-- M2: 아이템 CRUD의 서버 보장 (SHARE-07 멱등, RECORD-01, ITEM-07, ITEM-06 RLS)
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.local');
insert into public.profiles (id, display_name, avatar_color) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '사용자A', '#208AEF'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '사용자B', '#E5484D');

-- ════════ A: 오프라인 대기열 업로드 경로 (클라이언트 UUID, user_id 생략) ════════
set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}';

select lives_ok(
  $$insert into public.items (id, url, platform, title)
    values ('11111111-0000-0000-0000-000000000001', 'https://www.youtube.com/watch?v=abc', 'youtube', '제주 카페')
    on conflict (id) do nothing$$,
  'SHARE-07: user_id 없이 클라이언트 UUID로 저장할 수 있다');
select is((select user_id from public.items where id = '11111111-0000-0000-0000-000000000001'),
  'aaaaaaaa-0000-0000-0000-000000000001'::uuid,
  'SHARE-07: user_id는 로그인 사용자로 채워진다');

-- 업로드 중 응답이 끊겨 같은 요청을 다시 보낸 경우 (제목만 다른 재전송이어도 덮어쓰지 않는다)
select lives_ok(
  $$insert into public.items (id, url, platform, title)
    values ('11111111-0000-0000-0000-000000000001', 'https://www.youtube.com/watch?v=abc', 'youtube', '재전송')
    on conflict (id) do nothing$$,
  'SHARE-07: 같은 UUID 재전송은 에러 없이 끝난다');
select is((select count(*) from public.items where id = '11111111-0000-0000-0000-000000000001'), 1::bigint,
  'SHARE-07: 같은 UUID를 두 번 보내도 행은 1개');
select is((select title from public.items where id = '11111111-0000-0000-0000-000000000001'), '제주 카페',
  'SHARE-07: 재전송이 먼저 저장된 값을 덮어쓰지 않는다');

select throws_ok(
  $$insert into public.items (id, user_id, title)
    values ('11111111-0000-0000-0000-0000000000ff', 'bbbbbbbb-0000-0000-0000-000000000002', '사칭')$$,
  '42501', null,
  'SHARE-07: user_id를 다른 사람으로 지정하면 거부된다');

-- RECORD-01: 완료 토글
select lives_ok(
  $$update public.items set is_done = true, done_at = '2026-12-01 10:00+09'
    where id = '11111111-0000-0000-0000-000000000001'$$,
  'RECORD-01: 완료 처리 시 완료 날짜를 기록한다');
select is((select done_at from public.items where id = '11111111-0000-0000-0000-000000000001'),
  '2026-12-01 10:00+09'::timestamptz, 'RECORD-01: 완료 날짜가 저장된다');
select throws_ok(
  $$update public.items set is_done = true, done_at = null where id = '11111111-0000-0000-0000-000000000001'$$,
  '23514', null, 'RECORD-01: 완료인데 날짜가 없으면 거부');
select throws_ok(
  $$update public.items set is_done = false where id = '11111111-0000-0000-0000-000000000001'$$,
  '23514', null, 'RECORD-01: 취소하면서 날짜를 남기면 거부');
select lives_ok(
  $$update public.items set is_done = false, done_at = null where id = '11111111-0000-0000-0000-000000000001'$$,
  'RECORD-01: 다시 누르면 완료 취소 (날짜도 지움)');
reset role;

-- ════════ B: A의 아이템 수정·삭제 시도 (오프라인 대기열이 다른 계정으로 올라가는 경우 포함) ════════
set local role authenticated;
set local request.jwt.claims to '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}';
update public.items set title = '탈취' where id = '11111111-0000-0000-0000-000000000001';
delete from public.items where id = '11111111-0000-0000-0000-000000000001';
-- 같은 UUID로 B가 insert ... on conflict do nothing 해도 A의 행은 그대로
insert into public.items (id, title) values ('11111111-0000-0000-0000-000000000001', 'B가 같은 id') on conflict (id) do nothing;
reset role;
select is((select title from public.items where id = '11111111-0000-0000-0000-000000000001'), '제주 카페',
  'ITEM-06: 타인은 수정할 수 없다');
select is((select user_id from public.items where id = '11111111-0000-0000-0000-000000000001'),
  'aaaaaaaa-0000-0000-0000-000000000001'::uuid,
  'SHARE-07: 같은 UUID 충돌이어도 타인 행의 소유자가 바뀌지 않는다');

-- ════════ ITEM-07: 삭제 — 공유 노트에 담긴 복사본은 유지 ════════
insert into public.notes (id, owner_id, title) values
  ('22222222-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '제주 여행');
insert into public.note_items (id, note_id, source_item_id, title, added_by) values
  ('33333333-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001',
   '11111111-0000-0000-0000-000000000001', '제주 카페', 'aaaaaaaa-0000-0000-0000-000000000001');

set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}';
delete from public.items where id = '11111111-0000-0000-0000-000000000001';
select is((select count(*) from public.items where id = '11111111-0000-0000-0000-000000000001'), 0::bigint,
  'ITEM-07: 본인 아이템을 삭제할 수 있다');
reset role;
select is((select title from public.note_items where id = '33333333-0000-0000-0000-000000000001'), '제주 카페',
  'ITEM-07: 공유 노트에 담긴 복사본은 남는다');
select is((select source_item_id from public.note_items where id = '33333333-0000-0000-0000-000000000001'), null,
  'ITEM-07: 복사본의 원본 연결만 끊긴다');

select * from finish();
rollback;
