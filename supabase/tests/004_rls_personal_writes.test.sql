-- 보완: 실제 가입 경로(authenticated로 프로필 생성), 개인 테이블 쓰기 차단, 경계값
-- (test-reviewer 지적: profiles_insert·dismissed_merges·reminders/push_tokens with check·update/delete 공백)
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.local'),
  ('cccccccc-0000-0000-0000-000000000003', 'c@test.local');
insert into public.profiles (id, display_name, avatar_color) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '사용자A', '#208AEF'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '사용자B', '#E5484D');
insert into public.items (id, user_id, title) values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'A 링크'),
  ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'A 스크린샷'),
  ('11111111-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'B 아이템');
insert into public.item_shots (id, item_id, storage_path, sort_order) values
  ('55555555-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001/11111111-0000-0000-0000-000000000002/55555555-0000-0000-0000-000000000001.jpg', 0); -- 경로 규칙: M5 item_shots_guard
insert into public.reminders (id, item_id, user_id, type, every_days, next_fire_at) values
  ('66666666-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'repeat', 7, now() + interval '7 days');
insert into public.dismissed_merges (user_id, link_item_id, shot_item_id) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002');

-- ════════ C: 실제 온보딩 경로 (profile-api.ts의 upsert + select) ════════
set local role authenticated;
set local request.jwt.claims to '{"sub":"cccccccc-0000-0000-0000-000000000003","role":"authenticated"}';
select throws_ok(
  $$insert into public.profiles (id, display_name, avatar_color) values ('bbbbbbbb-0000-0000-0000-000000000099', '사칭', '#208AEF')$$,
  '42501', null,
  'AUTH-02: 다른 사람 id로 프로필을 만들 수 없다'
);
select lives_ok(
  $$insert into public.profiles (id, display_name, avatar_color, timezone)
    values ('cccccccc-0000-0000-0000-000000000003', '지수', '#30A46C', 'Asia/Seoul')
    on conflict (id) do update set display_name = excluded.display_name, avatar_color = excluded.avatar_color
    returning id$$,
  'AUTH-02: 로그인 사용자가 본인 프로필을 만든다 (표시 이름 2자 경계 포함)'
);
select is((select count(*) from public.categories), 7::bigint,
  'CAT-01: 실제 가입 경로(authenticated)에서도 기본 카테고리 7개가 생긴다');
select lives_ok(
  $$insert into public.profiles (id, display_name, avatar_color)
    values ('cccccccc-0000-0000-0000-000000000003', '지수2', '#30A46C')
    on conflict (id) do update set display_name = excluded.display_name returning id$$,
  'AUTH-02: 저장을 두 번 눌러도(upsert) 실패하지 않는다'
);
select is((select count(*) from public.categories), 7::bigint, 'CAT-01: 다시 저장해도 카테고리가 늘지 않는다');
select is((select display_name from public.profiles where id = 'cccccccc-0000-0000-0000-000000000003'), '지수2',
  'AUTH-02: 본인 프로필 수정이 반영된다');
reset role;

-- ════════ B: A의 개인 데이터 쓰기 시도 ════════
set local role authenticated;
set local request.jwt.claims to '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}';
select is((select count(*) from public.dismissed_merges), 0::bigint, 'CLIP-03 RLS: 타인 병합 거절 기록 조회 불가');
select throws_ok(
  $$insert into public.dismissed_merges (user_id, link_item_id, shot_item_id)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001')$$,
  '42501', null,
  'CLIP-03 RLS: 타인 명의로 병합 거절 기록을 쓸 수 없다'
);
select throws_ok(
  $$insert into public.dismissed_merges (user_id, link_item_id, shot_item_id)
    values ('bbbbbbbb-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002')$$,
  '23503', null,
  'CLIP-03: 본인 명의라도 타인 아이템 쌍은 기록할 수 없다 (복합 FK)'
);
select throws_ok(
  $$insert into public.reminders (item_id, user_id, type, every_days, next_fire_at)
    values ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'repeat', 7, now() + interval '7 days')$$,
  '42501', null,
  'REM RLS: 타인 아이템·명의로 알림을 만들 수 없다'
);
select throws_ok(
  $$insert into public.reminders (item_id, user_id, type, every_days, next_fire_at)
    values ('11111111-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'repeat', 7, now() + interval '7 days')$$,
  '42501', null,
  'REM(M8): 본인 명의라도 알림을 직접 만들 수 없다 — set_reminder로만 (타인 아이템 거부는 016에서)'
);
select throws_ok(
  $$insert into public.push_tokens (user_id, token, platform) values ('aaaaaaaa-0000-0000-0000-000000000001', 'stolen', 'web')$$,
  '42501', null,
  'RLS(PRD 8장) push_tokens: 타인 명의로 푸시 토큰을 등록할 수 없다'
);
update public.categories set name = '탈취' where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
delete from public.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.item_shots set storage_path = 'b/evil.jpg' where id = '55555555-0000-0000-0000-000000000001';
delete from public.item_shots where id = '55555555-0000-0000-0000-000000000001';
select throws_ok(
  $$update public.reminders set enabled = false where id = '66666666-0000-0000-0000-000000000001'$$,
  '42501', null,
  'REM(M8): 알림을 직접 바꿀 수 없다 (발송 시각 조작 방지 — set_reminder로만)'
);
delete from public.reminders where id = '66666666-0000-0000-0000-000000000001';
delete from public.dismissed_merges where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
reset role;

select is((select count(*) from public.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and name = '탈취'), 0::bigint,
  'RLS(PRD 8장) categories: 타인 카테고리 수정 불가');
select is((select count(*) from public.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 7::bigint,
  'RLS(PRD 8장) categories: 타인 카테고리 삭제 불가');
select is((select storage_path from public.item_shots where id = '55555555-0000-0000-0000-000000000001'), 'aaaaaaaa-0000-0000-0000-000000000001/11111111-0000-0000-0000-000000000002/55555555-0000-0000-0000-000000000001.jpg',
  'RLS(PRD 8장) item_shots: 타인 스크린샷 수정 불가');
select is((select enabled from public.reminders where id = '66666666-0000-0000-0000-000000000001'), true,
  'RLS(PRD 8장) reminders: 타인 알림 수정 불가');
select is((select count(*) from public.reminders where id = '66666666-0000-0000-0000-000000000001'), 1::bigint,
  'RLS(PRD 8장) reminders: 타인 알림 삭제 불가');
select is((select count(*) from public.dismissed_merges), 1::bigint, 'CLIP-03 RLS: 타인 병합 거절 기록 삭제 불가');

-- ════════ A: 본인 데이터는 쓸 수 있다 (허용 쪽 단언) ════════
set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}';
select is((select count(*) from public.dismissed_merges), 1::bigint, 'CLIP-03 RLS: 본인 병합 거절 기록 조회');
select lives_ok($$delete from public.item_shots where id = '55555555-0000-0000-0000-000000000001'$$, 'RLS(PRD 8장) item_shots: 본인 스크린샷 삭제');
select is((select count(*) from public.item_shots), 0::bigint, 'RLS(PRD 8장) item_shots: 본인 삭제가 반영된다');
reset role;

-- ════════ 경계값 (ITEM-01) ════════
select lives_ok(
  $$insert into public.items (user_id, title) values ('aaaaaaaa-0000-0000-0000-000000000001', '가')$$,
  'ITEM-01: 제목 1자 허용 (하한)'
);
select lives_ok(
  $$insert into public.items (user_id, title, memo) values ('aaaaaaaa-0000-0000-0000-000000000001', '메모 경계', repeat('가', 500))$$,
  'ITEM-01: 메모 500자 허용 (상한)'
);
select lives_ok(
  $$insert into public.items (user_id, title, memo) values ('aaaaaaaa-0000-0000-0000-000000000001', '빈 메모', '')$$,
  'ITEM-01: 메모 0자 허용'
);
-- 2자 표시 이름은 위 C의 '지수'로 검증. 여기서는 1자 거부와 짝을 맞춰 2자 허용을 postgres로도 확인
select lives_ok(
  $$update public.profiles set display_name = '나연' where id = 'bbbbbbbb-0000-0000-0000-000000000002'$$,
  'AUTH-02: 표시 이름 2자 허용 (하한)'
);

select * from finish();
rollback;
