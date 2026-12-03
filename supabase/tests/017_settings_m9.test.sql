-- M9-1 마이페이지 설정 (PRD 7.14 SET-02, 12장 "기기 시간대 변경", 7.1 AUTH-04)
-- SET-02: 알림 종류별 켜기·끄기 칸 / 시간대 변경 → 예정 알림 재계산 / AUTH-04: 소유 노트는 가장 먼저 참여한 멤버에게, 없으면 삭제
-- 결정(2026-12-02): 탈퇴 시 남의 노트에 담은 항목·댓글도 삭제
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

insert into auth.users (id, email) values
  ('a9000000-0000-0000-0000-0000000000a1', 'set-a@test.local'),
  ('a9000000-0000-0000-0000-0000000000b2', 'set-b@test.local'),
  ('a9000000-0000-0000-0000-0000000000c3', 'set-c@test.local'),
  ('a9000000-0000-0000-0000-0000000000d4', 'set-d@test.local'),
  ('a9000000-0000-0000-0000-0000000000e5', 'set-e@test.local'),
  ('a9000000-0000-0000-0000-0000000000f6', 'set-f@test.local');
insert into public.profiles (id, display_name, avatar_color, timezone) values
  ('a9000000-0000-0000-0000-0000000000a1', '떠나는A', '#208AEF', 'Asia/Seoul'),
  ('a9000000-0000-0000-0000-0000000000b2', '멤버B', '#E5484D', 'Asia/Seoul'),
  ('a9000000-0000-0000-0000-0000000000c3', '멤버C', '#30A46C', 'Asia/Seoul'),
  ('a9000000-0000-0000-0000-0000000000d4', '멤버D', '#F76B15', 'Asia/Seoul'),
  ('a9000000-0000-0000-0000-0000000000e5', '시간대E', '#208AEF', 'Asia/Seoul'),
  ('a9000000-0000-0000-0000-0000000000f6', '시간대F', '#208AEF', 'Asia/Seoul');

-- ── SET-02 알림 종류별 칸
select results_eq($$select notify_reminders, notify_note_activity, notify_input_guide from public.profiles where id = 'a9000000-0000-0000-0000-0000000000a1'$$,
  $$values (true, true, true)$$, 'SET-02: 새 프로필은 게시물 알림·노트 활동·입력 안내 모두 켜짐');

-- ── 시간대 재계산 준비: A의 알림 (서울)
insert into public.items (id, user_id, title) values
  ('a9100000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-0000000000a1', '날짜 알림'),
  ('a9100000-0000-0000-0000-000000000002', 'a9000000-0000-0000-0000-0000000000a1', '반복 알림'),
  ('a9100000-0000-0000-0000-000000000003', 'a9000000-0000-0000-0000-0000000000a1', '나간 알림'),
  ('a9100000-0000-0000-0000-000000000005', 'a9000000-0000-0000-0000-0000000000b2', 'B 알림');
insert into public.reminders (item_id, user_id, type, target_date, lead_days, every_days, anchor_date, next_fire_at, fired) values
  ('a9100000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-0000000000a1', 'date', '2030-01-10', 1, null, null, '2030-01-09 00:00+00', false),
  ('a9100000-0000-0000-0000-000000000002', 'a9000000-0000-0000-0000-0000000000a1', 'repeat', null, null, 7, '2030-01-01', '2030-01-08 00:00+00', false),
  ('a9100000-0000-0000-0000-000000000003', 'a9000000-0000-0000-0000-0000000000a1', 'date', '2026-01-10', 0, null, null, '2026-01-10 00:00+00', true),
  ('a9100000-0000-0000-0000-000000000005', 'a9000000-0000-0000-0000-0000000000b2', 'date', '2030-01-10', 1, null, null, '2030-01-09 00:00+00', false);

set local role authenticated;
set local request.jwt.claims to '{"sub":"a9000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

-- SET-02 본인만 바꾼다
update public.profiles set notify_reminders = false, notify_note_activity = false where id = 'a9000000-0000-0000-0000-0000000000a1';
update public.profiles set notify_reminders = false where id = 'a9000000-0000-0000-0000-0000000000b2';
select results_eq($$select notify_reminders, notify_note_activity from public.profiles where id = 'a9000000-0000-0000-0000-0000000000a1'$$,
  $$values (false, false)$$, 'SET-02: 본인 알림 종류를 끌 수 있다');

-- 시간대
select throws_like($$update public.profiles set timezone = 'Mars/Olympus' where id = 'a9000000-0000-0000-0000-0000000000a1'$$,
  '%TIMEZONE_INVALID%', 'PRD 12장: 없는 시간대 이름은 저장하지 않는다 (발송 시각 계산이 깨지지 않게)');
select lives_ok($$update public.profiles set timezone = 'America/New_York' where id = 'a9000000-0000-0000-0000-0000000000a1'$$,
  'PRD 12장: 시간대를 바꾼다');
select throws_ok($$select public.recalc_reminders('a9000000-0000-0000-0000-0000000000a1', 'Asia/Seoul', 'UTC', now())$$, '42501', null,
  'PRD 12장 권한: 재계산 함수는 서버 전용');
reset role;

select is(public.reminder_local_9am('2030-01-09', 'America/New_York'), '2030-01-09 14:00+00'::timestamptz, '전제: 뉴욕 1/9 09:00 = 14:00Z');
select is((select next_fire_at from public.reminders where item_id = 'a9100000-0000-0000-0000-000000000001'), '2030-01-09 14:00+00'::timestamptz,
  'PRD 12장: 날짜 기준은 (날짜 − 시점) 09:00을 새 시간대(뉴욕)로 (서울 00:00Z → 뉴욕 14:00Z)');
select results_eq($$select anchor_date, next_fire_at from public.reminders where item_id = 'a9100000-0000-0000-0000-000000000002'$$,
  $$values ('2030-01-01'::date, '2030-01-08 14:00+00'::timestamptz)$$, 'PRD 12장: 반복은 기준일 그대로, 새 시간대 09:00 회차');
select is((select next_fire_at from public.reminders where item_id = 'a9100000-0000-0000-0000-000000000003'), '2026-01-10 00:00+00'::timestamptz,
  'PRD 12장: 이미 나간 날짜 알림은 그대로');
select is((select next_fire_at from public.reminders where item_id = 'a9100000-0000-0000-0000-000000000005'), '2030-01-09 00:00+00'::timestamptz,
  'PRD 12장: 다른 사용자의 알림은 그대로');
select is((select notify_reminders from public.profiles where id = 'a9000000-0000-0000-0000-0000000000b2'), true,
  'RLS: 남의 알림 설정은 바꿀 수 없다');
-- 같은 시간대로 다시 저장하면 재계산하지 않는다 (수동으로 바꾼 값이 그대로)
update public.reminders set next_fire_at = '2031-01-01 00:00+00' where item_id = 'a9100000-0000-0000-0000-000000000002';
update public.profiles set timezone = 'America/New_York' where id = 'a9000000-0000-0000-0000-0000000000a1';
select is((select next_fire_at from public.reminders where item_id = 'a9100000-0000-0000-0000-000000000002'), '2031-01-01 00:00+00'::timestamptz,
  '시간대가 같으면 재계산하지 않는다');

-- ── PRD 12장 재계산 (고정된 "지금" — 실행 시각과 무관)
insert into public.items (id, user_id, title) values
  ('a9100000-0000-0000-0000-0000000000e1', 'a9000000-0000-0000-0000-0000000000e5', '기준일 없는 반복'),
  ('a9100000-0000-0000-0000-0000000000e2', 'a9000000-0000-0000-0000-0000000000e5', '꺼진 알림'),
  ('a9100000-0000-0000-0000-0000000000f1', 'a9000000-0000-0000-0000-0000000000f6', '당일 알림');
insert into public.reminders (item_id, user_id, type, target_date, lead_days, every_days, anchor_date, next_fire_at, fired, enabled, created_at) values
  -- 만든 시각 12-01 16:00Z = 서울 12-02 / 뉴욕 12-01 → 옛 시간대(서울)로 읽어야 기준일 12-02
  ('a9100000-0000-0000-0000-0000000000e1', 'a9000000-0000-0000-0000-0000000000e5', 'repeat', null, null, 14, null, '2026-12-16 00:00+00', false, true, '2026-12-01 16:00+00'),
  ('a9100000-0000-0000-0000-0000000000e2', 'a9000000-0000-0000-0000-0000000000e5', 'date', '2030-01-10', 1, null, null, '2030-01-09 00:00+00', false, false, now()),
  ('a9100000-0000-0000-0000-0000000000f1', 'a9000000-0000-0000-0000-0000000000f6', 'date', '2026-12-02', 0, null, null, '2026-12-02 00:00+00', false, true, now());
select is(public.recalc_reminders('a9000000-0000-0000-0000-0000000000e5', 'Asia/Seoul', 'America/New_York', '2026-12-02 00:00+00'), 1,
  'PRD 12장: 켜진 예정 알림만 다시 계산 (꺼진 알림 제외 → 1건)');
select results_eq($$select anchor_date, next_fire_at from public.reminders where item_id = 'a9100000-0000-0000-0000-0000000000e1'$$,
  $$values ('2026-12-02'::date, '2026-12-16 14:00+00'::timestamptz)$$,
  'PRD 12장: 기준일이 없던 반복은 옛 시간대(서울)의 만든 날(12-02)을 기준일로 고정 → 뉴욕 09:00 첫 회차');
select is((select next_fire_at from public.reminders where item_id = 'a9100000-0000-0000-0000-0000000000e2'), '2030-01-09 00:00+00'::timestamptz,
  'PRD 12장: 꺼진 알림은 그대로');
-- 결정: 새 시간대로는 이미 지난 날짜 알림은 그대로 두고 다음 발송(1분 안)에 보낸다
-- 키리티마티(UTC+14) 12-02 09:00 = 12-01 19:00Z, 지금(고정) 12-01 20:00Z → 이미 지남
select is(public.recalc_reminders('a9000000-0000-0000-0000-0000000000f6', 'Asia/Seoul', 'Pacific/Kiritimati', '2026-12-01 20:00+00'), 1,
  'PRD 12장: 당일 알림 재계산');
select results_eq($$select next_fire_at, fired from public.reminders where item_id = 'a9100000-0000-0000-0000-0000000000f1'$$,
  $$values ('2026-12-01 19:00+00'::timestamptz, false)$$, 'PRD 12장 결정: 새 시간대로 이미 지난 시각이어도 버리지 않고 그대로 (fired 아님)');
select ok(exists (select 1 from public.claim_due_reminders() c where c.item_id = 'a9100000-0000-0000-0000-0000000000f1'),
  'PRD 12장 결정: 그 알림은 다음 발송에서 바로 나간다');
-- 없는 시간대로는 가입(프로필 생성)도 할 수 없다
insert into auth.users (id, email) values ('a9000000-0000-0000-0000-0000000000f7', 'set-g@test.local');
select throws_like($$insert into public.profiles (id, display_name, avatar_color, timezone) values ('a9000000-0000-0000-0000-0000000000f7', '가입G', '#208AEF', 'Seoul')$$,
  '%TIMEZONE_INVALID%', 'PRD 11장: 프로필을 만들 때도 시간대 이름을 확인한다');

-- ── AUTH-04 계정 삭제 준비
-- N1: A 소유, C가 B보다 먼저 참여 → C에게 / N2: A 혼자 → 삭제 / N3: B 소유, A가 항목·댓글 / N4: A 소유, B·D 같은 시각 참여 → user_id 순(B)
insert into public.notes (id, owner_id, title) values
  ('a9200000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-0000000000a1', 'A의 여행'),
  ('a9200000-0000-0000-0000-000000000002', 'a9000000-0000-0000-0000-0000000000a1', 'A 혼자'),
  ('a9200000-0000-0000-0000-000000000003', 'a9000000-0000-0000-0000-0000000000b2', 'B의 맛집'),
  ('a9200000-0000-0000-0000-000000000004', 'a9000000-0000-0000-0000-0000000000a1', 'A의 전시');
insert into public.note_members (note_id, user_id, role, push_enabled, joined_at) values
  ('a9200000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-0000000000b2', 'member', true, '2026-11-02 00:00+00'),
  ('a9200000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-0000000000c3', 'member', true, '2026-11-01 00:00+00'),
  ('a9200000-0000-0000-0000-000000000003', 'a9000000-0000-0000-0000-0000000000a1', 'member', true, '2026-11-01 00:00+00'),
  ('a9200000-0000-0000-0000-000000000004', 'a9000000-0000-0000-0000-0000000000d4', 'member', true, '2026-11-05 00:00+00'),
  ('a9200000-0000-0000-0000-000000000004', 'a9000000-0000-0000-0000-0000000000b2', 'member', true, '2026-11-05 00:00+00');
insert into public.note_items (id, note_id, title, added_by) values
  ('a9300000-0000-0000-0000-000000000001', 'a9200000-0000-0000-0000-000000000001', 'A가 담은 것(N1)', 'a9000000-0000-0000-0000-0000000000a1'),
  ('a9300000-0000-0000-0000-000000000002', 'a9200000-0000-0000-0000-000000000001', 'B가 담은 것(N1)', 'a9000000-0000-0000-0000-0000000000b2'),
  ('a9300000-0000-0000-0000-000000000003', 'a9200000-0000-0000-0000-000000000003', 'A가 담은 것(N3)', 'a9000000-0000-0000-0000-0000000000a1'),
  ('a9300000-0000-0000-0000-000000000004', 'a9200000-0000-0000-0000-000000000003', 'B가 담은 것(N3)', 'a9000000-0000-0000-0000-0000000000b2');
insert into public.note_comments (note_item_id, user_id, body) values
  ('a9300000-0000-0000-0000-000000000004', 'a9000000-0000-0000-0000-0000000000a1', 'A의 댓글'),
  ('a9300000-0000-0000-0000-000000000004', 'a9000000-0000-0000-0000-0000000000b2', 'B의 댓글');
insert into public.note_item_likes (note_item_id, user_id) values
  ('a9300000-0000-0000-0000-000000000004', 'a9000000-0000-0000-0000-0000000000a1'),
  ('a9300000-0000-0000-0000-000000000004', 'a9000000-0000-0000-0000-0000000000b2');
insert into public.note_invites (note_id, token, created_by, expires_at) values
  ('a9200000-0000-0000-0000-000000000001', 'a9-invite-by-a', 'a9000000-0000-0000-0000-0000000000a1', now() + interval '7 days'),
  ('a9200000-0000-0000-0000-000000000003', 'a9-invite-by-b', 'a9000000-0000-0000-0000-0000000000b2', now() + interval '7 days');

select throws_ok($$set local role authenticated; select public.prepare_account_deletion('a9000000-0000-0000-0000-0000000000b2')$$, '42501', null,
  'AUTH-04 권한: 계정 삭제 준비는 서버 전용 (남의 계정을 정리할 수 없다)');
reset role;

-- 준비 없이 지우면 실패한다 (M6에서 찾은 결함 — notes.owner_id·note_items.added_by에 연쇄 삭제 없음)
select throws_ok($$delete from auth.users where id = 'a9000000-0000-0000-0000-0000000000a1'$$, '23503', null,
  'AUTH-04 전제: 소유 노트가 있는 사용자는 준비 없이 지울 수 없다');

select is(public.prepare_account_deletion('a9000000-0000-0000-0000-0000000000a1'),
  '{"transferred_notes": 2, "deleted_notes": 1, "removed_note_items": 2, "note_shot_paths": []}'::jsonb, 'AUTH-04: 넘긴 노트 2·지운 노트 1·지운 항목 2');
select results_eq($$select owner_id from public.notes where id = 'a9200000-0000-0000-0000-000000000001'$$,
  $$values ('a9000000-0000-0000-0000-0000000000c3'::uuid)$$, 'AUTH-04: 소유 노트는 가장 먼저 참여한 멤버(C)에게');
select results_eq($$select user_id, role from public.note_members where note_id = 'a9200000-0000-0000-0000-000000000001' order by user_id$$,
  $$values ('a9000000-0000-0000-0000-0000000000b2'::uuid, 'member'::text), ('a9000000-0000-0000-0000-0000000000c3'::uuid, 'owner'::text)$$,
  'AUTH-04: 새 소유자가 owner, 떠나는 사람은 멤버에서 빠짐, 소유자는 한 명');
select is_empty($$select 1 from public.notes where id = 'a9200000-0000-0000-0000-000000000002'$$, 'AUTH-04: 다른 멤버가 없는 노트는 삭제');
select results_eq($$select owner_id from public.notes where id = 'a9200000-0000-0000-0000-000000000004'$$,
  $$values ('a9000000-0000-0000-0000-0000000000b2'::uuid)$$, 'AUTH-04: 같은 시각에 참여했으면 순서를 고정(user_id 순)');
select results_eq($$select title from public.note_items where id::text like 'a9300000%' order by title$$,
  $$values ('B가 담은 것(N1)'::text), ('B가 담은 것(N3)')$$, '결정: 떠나는 사람이 담은 항목은 남의 노트에서도 삭제, 다른 사람 것은 그대로');

select results_eq($$select token, revoked from public.note_invites where token like 'a9-invite-%' order by token$$,
  $$values ('a9-invite-by-a'::text, true), ('a9-invite-by-b', false)$$,
  'AUTH-04: 떠나는 사람이 만든 초대 링크는 무효 (넘겨받은 노트에 모르는 링크가 남지 않게), 다른 사람 링크는 그대로');
select lives_ok($$delete from auth.users where id = 'a9000000-0000-0000-0000-0000000000a1'$$, 'AUTH-04: 준비 후에는 계정을 지울 수 있다');
select is_empty($$select 1 from public.profiles where id = 'a9000000-0000-0000-0000-0000000000a1'
  union all select 1 from public.items where user_id = 'a9000000-0000-0000-0000-0000000000a1'
  union all select 1 from public.reminders where user_id = 'a9000000-0000-0000-0000-0000000000a1'
  union all select 1 from public.note_members where user_id = 'a9000000-0000-0000-0000-0000000000a1'$$,
  'AUTH-04: 프로필·아이템·알림·멤버십이 함께 지워진다');
select results_eq($$select body from public.note_comments order by body$$, $$values ('B의 댓글'::text)$$, 'AUTH-04 결정: 떠나는 사람의 댓글도 삭제, 다른 사람 댓글은 그대로');
select results_eq($$select user_id from public.note_item_likes where note_item_id = 'a9300000-0000-0000-0000-000000000004'$$,
  $$values ('a9000000-0000-0000-0000-0000000000b2'::uuid)$$, 'AUTH-04 결정: 떠나는 사람의 좋아요도 삭제');
select is_empty($$select 1 from public.note_activities where actor_id = 'a9000000-0000-0000-0000-0000000000a1'$$,
  'AUTH-04: 떠나는 사람이 남긴 활동 기록도 삭제');
select is(public.prepare_account_deletion('a9000000-0000-0000-0000-0000000000a1'),
  '{"transferred_notes": 0, "deleted_notes": 0, "removed_note_items": 0, "note_shot_paths": []}'::jsonb, 'AUTH-04: 같은 사용자로 다시 불러도 안전 (이미 정리돼 0건)');
select results_eq($$select owner_id from public.notes where id = 'a9200000-0000-0000-0000-000000000001'$$,
  $$values ('a9000000-0000-0000-0000-0000000000c3'::uuid)$$, 'AUTH-04: 다시 불러도 넘긴 소유자는 그대로');
select ok(not has_function_privilege('authenticated', 'public.prepare_account_deletion(uuid)', 'execute')
          and has_function_privilege('service_role', 'public.prepare_account_deletion(uuid)', 'execute'),
  'AUTH-04 권한: 계정 삭제 준비는 service_role만');

select * from finish();
rollback;
