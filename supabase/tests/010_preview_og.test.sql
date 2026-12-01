-- PREVIEW-01 개방형 og 메타데이터 저장 / RULE-01 폐쇄형에는 서버 og 값이 있을 수 없다 (8장 items_closed_no_og)
-- 앱은 Edge Function 결과를 items.og_image_url·og_title_suggestion에 대기열 update로 저장한다. RLS로 내 것만.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

-- throws_like: 메시지에 제약 이름(items_closed_no_og)이 들어 있어야 통과 — 다른 check 위반으로 통과하지 않게

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-0000000000aa', 'og-a@test.local'),
  ('bbbbbbbb-0000-0000-0000-0000000000bb', 'og-b@test.local');
insert into public.profiles (id, display_name, avatar_color) values
  ('aaaaaaaa-0000-0000-0000-0000000000aa', '사용자A', '#208AEF'),
  ('bbbbbbbb-0000-0000-0000-0000000000bb', '사용자B', '#E5484D');

set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-0000000000aa","role":"authenticated"}';

insert into public.items (id, url, platform, is_closed) values
  ('aaaa0000-0000-0000-0000-000000000001', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'youtube', false),
  ('aaaa0000-0000-0000-0000-000000000002', 'https://www.instagram.com/reel/C9xR2mKp7Ab/', 'instagram', true);

-- 개방형: 업로드 뒤 og 값 저장
select lives_ok(
  $$update public.items set og_image_url = 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg', og_title_suggestion = 'Never Gonna Give You Up'
    where id = 'aaaa0000-0000-0000-0000-000000000001'$$,
  'PREVIEW-01: 개방형 아이템에 og 이미지·제목 제안을 저장할 수 있다');

-- 제목 제안은 제목이 아니다: 저장해도 pending 유지 (사용자가 [완료]해야 title)
select is((select status from public.items where id = 'aaaa0000-0000-0000-0000-000000000001'), 'pending',
  'PREVIEW-01: og 제목 제안을 저장해도 아이템 제목은 비어 있고 pending 그대로');

-- 개방형: 업로드 전 생성 요청에 og 값이 합쳐진 경우
select lives_ok(
  $$insert into public.items (id, url, platform, is_closed, og_image_url, og_title_suggestion)
    values ('aaaa0000-0000-0000-0000-000000000003', 'https://blog.naver.com/moa/223456789', 'naver_blog', false,
            'https://blogthumb.pstatic.net/a.jpg', '성수 카페 투어')$$,
  'PREVIEW-01: 생성 요청에 og 값이 합쳐져도 저장된다 (SHARE-07 대기열 병합)');

-- RULE-01: 폐쇄형에는 og 값을 둘 수 없다
select throws_like(
  $$update public.items set og_image_url = 'https://example.com/x.jpg' where id = 'aaaa0000-0000-0000-0000-000000000002'$$,
  '%items_closed_no_og%',
  'RULE-01: 폐쇄형 아이템에 og 이미지를 저장하면 거부된다');
select throws_like(
  $$update public.items set og_title_suggestion = '섞여 들어온 제목' where id = 'aaaa0000-0000-0000-0000-000000000002'$$,
  '%items_closed_no_og%',
  'RULE-01: 폐쇄형 아이템에 og 제목 제안을 저장하면 거부된다');
select throws_like(
  $$insert into public.items (url, platform, is_closed, og_image_url)
    values ('https://vm.tiktok.com/ZMabc/', 'tiktok', true, 'https://example.com/x.jpg')$$,
  '%items_closed_no_og%',
  'RULE-01: og 값을 가진 폐쇄형 아이템은 만들 수 없다');

-- RLS: 다른 사용자는 내 아이템의 og 값을 바꾸지 못한다 (0행)
set local request.jwt.claims to '{"sub":"bbbbbbbb-0000-0000-0000-0000000000bb","role":"authenticated"}';
update public.items set og_image_url = 'https://evil.example.com/x.jpg' where id = 'aaaa0000-0000-0000-0000-000000000001';
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-0000000000aa","role":"authenticated"}';
select is((select og_image_url from public.items where id = 'aaaa0000-0000-0000-0000-000000000001'),
  'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg',
  'RLS: 다른 사용자의 og 값 수정은 반영되지 않는다');

-- 개방형 → 폐쇄형으로 바꾸려면 og 값도 비워야 한다 (값이 남은 채 폐쇄형이 되지 않음)
select throws_like(
  $$update public.items set is_closed = true, platform = 'instagram' where id = 'aaaa0000-0000-0000-0000-000000000001'$$,
  '%items_closed_no_og%',
  'RULE-01: og 값이 남은 채로 폐쇄형으로 바뀔 수 없다');

select * from finish();
rollback;
