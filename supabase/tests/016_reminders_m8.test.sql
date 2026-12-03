-- M8 알림 (PRD 7.13): REM-01 발송 시각(사용자 시간대 09:00, 날짜 기준·반복), REM-02 과거 시각 거부, REM-03·04 발송 클레임(1회·다음 미래 시각),
-- REM-07 변경·끄기 + NOTE-10 노트 활동 푸시 묶음(10분, 노트별 끄기)
-- 결정(2026-12-01): "매달"은 달력 기준(기준일에서 k개월, 말일 보정)
begin;
create extension if not exists pgtap with schema extensions;
select plan(57);

-- ── REM-01 시각 계산 (고정 날짜)
select is(public.reminder_local_9am('2026-12-25', 'Asia/Seoul'), '2026-12-25 00:00:00+00'::timestamptz, 'REM-01: 서울 09:00 = UTC 00:00');
select is(public.reminder_local_9am('2026-12-25', 'America/New_York'), '2026-12-25 14:00:00+00'::timestamptz, 'REM-01: 뉴욕(겨울, UTC-5) 09:00 = UTC 14:00');
select is(public.reminder_local_9am('2026-07-01', 'America/New_York'), '2026-07-01 13:00:00+00'::timestamptz, 'REM-01: 뉴욕(서머타임, UTC-4) 09:00 = UTC 13:00');
select is(public.reminder_repeat_at('2026-01-31', 30, 1, 'Asia/Seoul'), '2026-02-28 00:00:00+00'::timestamptz, '매달 경계: 1/31 → 2/28 (말일 보정)');
select is(public.reminder_repeat_at('2026-01-31', 30, 2, 'Asia/Seoul'), '2026-03-31 00:00:00+00'::timestamptz, '매달 경계: 기준일에서 다시 계산 → 3/31 (2/28에서 밀리지 않음)');
select is(public.reminder_repeat_at('2028-01-31', 30, 1, 'Asia/Seoul'), '2028-02-29 00:00:00+00'::timestamptz, '매달 경계: 윤년 2/29');
select is(public.reminder_repeat_at('2026-12-01', 14, 1, 'Asia/Seoul'), '2026-12-15 00:00:00+00'::timestamptz, '2주마다: 기준일 + 14일');
select is(public.reminder_repeat_at('2026-12-28', 7, 1, 'Asia/Seoul'), '2027-01-04 00:00:00+00'::timestamptz, '매주: 해를 넘김');
select is(public.reminder_next_repeat('2026-01-31', 30, 'Asia/Seoul', '2026-03-31 00:00:00+00'), '2026-04-30 00:00:00+00'::timestamptz,
  'REM-04: 다음 발송은 지금보다 뒤 (지금과 같은 시각이면 다음 회차)');
select is(public.reminder_next_repeat('2026-01-31', 30, 'Asia/Seoul', '2026-03-30 23:59:00+00'), '2026-03-31 00:00:00+00'::timestamptz,
  'REM-04: 1분 전이면 그 회차');
select is(public.reminder_next_repeat('2026-01-01', 7, 'Asia/Seoul', '2026-03-01 00:00:00+00'), '2026-03-05 00:00:00+00'::timestamptz,
  'REM-04: 오래 멈췄다 복구돼도 지난 회차는 건너뛰고 다음 미래 시각 (매주)');

-- ── REM-01·02 설정값 → 첫 발송 (고정된 "지금" — 실행 시각과 무관하게 시간대·경계를 검증)
select results_eq($$select o_anchor, o_fire from public.reminder_plan('repeat', null, null, 7, 'Asia/Seoul', '2026-12-01 23:30+00')$$,
  $$values ('2026-12-02'::date, '2026-12-09 00:00+00'::timestamptz)$$,
  'REM-01: 반복 기준일 = 사용자 시간대의 오늘 (UTC 12-01 23:30 = 서울 12-02 08:30) → 첫 발송 = 기준일 + 7일 09:00');
select is((select o_fire from public.reminder_plan('repeat', null, null, 14, 'Asia/Seoul', '2026-12-01 23:30+00')),
  '2026-12-16 00:00+00'::timestamptz, 'REM-01: 2주마다 첫 발송 = 기준일 + 14일 09:00');
select is((select o_fire from public.reminder_plan('repeat', null, null, 30, 'Asia/Seoul', '2026-12-01 23:30+00')),
  '2027-01-02 00:00+00'::timestamptz, 'REM-01: 매달 첫 발송 = 다음 달 같은 날 09:00');
select results_eq($$select o_anchor, o_fire from public.reminder_plan('repeat', null, null, 7, 'America/New_York', '2026-12-02 04:30+00')$$,
  $$values ('2026-12-01'::date, '2026-12-08 14:00+00'::timestamptz)$$,
  'REM-01: 뉴욕 사용자는 뉴욕의 오늘(12-01 23:30) 기준, 뉴욕 09:00');
select results_eq($$select o_anchor, o_fire from public.reminder_plan('date', '2026-12-20', 3, null, 'Asia/Seoul', '2026-12-01 00:00+00')$$,
  $$values (null::date, '2026-12-17 00:00+00'::timestamptz)$$, 'REM-01: 3일 전 = (날짜 − 3일) 09:00');
select is((select o_fire from public.reminder_plan('date', '2026-12-02', 0, null, 'Asia/Seoul', '2026-12-01 23:59:59+00')),
  '2026-12-02 00:00+00'::timestamptz, 'REM-02 경계: 발송 1초 전이면 저장 가능 (당일 09:00)');
select throws_like($$select * from public.reminder_plan('date', '2026-12-02', 0, null, 'Asia/Seoul', '2026-12-02 00:00+00')$$,
  '%REMINDER_IN_PAST%', 'REM-02 경계: 지금이 발송 시각과 같으면 이미 지남');
select throws_like($$select * from public.reminder_plan('date', '2026-12-02', 0, null, 'Asia/Seoul', '2026-12-02 00:00:01+00')$$,
  '%REMINDER_IN_PAST%', 'REM-02 경계: 발송 1초 뒤면 거부');

-- ── 사용자·아이템
insert into auth.users (id, email) values
  ('a8000000-0000-0000-0000-0000000000a1', 'rem-a@test.local'),
  ('a8000000-0000-0000-0000-0000000000a2', 'rem-b@test.local'),
  ('a8000000-0000-0000-0000-0000000000a3', 'rem-c@test.local'),
  ('a8000000-0000-0000-0000-0000000000a4', 'rem-d@test.local');
insert into public.profiles (id, display_name, avatar_color, timezone) values
  ('a8000000-0000-0000-0000-0000000000a1', '서울', '#208AEF', 'Asia/Seoul'),
  ('a8000000-0000-0000-0000-0000000000a2', '뉴욕', '#E5484D', 'America/New_York'),
  ('a8000000-0000-0000-0000-0000000000a3', '지수', '#30A46C', 'Asia/Seoul'),
  ('a8000000-0000-0000-0000-0000000000a4', '민호', '#F76B15', 'Asia/Seoul');
insert into public.items (id, user_id, title) values
  ('a8100000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-0000000000a1', '제주 항공권'),
  ('a8100000-0000-0000-0000-000000000002', 'a8000000-0000-0000-0000-0000000000a1', '전시 예약'),
  ('a8100000-0000-0000-0000-000000000003', 'a8000000-0000-0000-0000-0000000000a2', '뉴욕 항목');

-- 기대값은 서버 전용 계산 함수로 미리 구해 둔다 (로그인 사용자는 이 함수를 직접 부를 수 없다)
select public.reminder_local_9am(current_date + 23, 'Asia/Seoul') as want_date_fire \gset
select (now() at time zone 'Asia/Seoul')::date as want_anchor, public.reminder_local_9am((now() at time zone 'Asia/Seoul')::date + 7, 'Asia/Seoul') as want_weekly_fire \gset
select public.reminder_local_9am(current_date + 29, 'America/New_York') as want_ny_fire \gset

set local role authenticated;
set local request.jwt.claims to '{"sub":"a8000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

-- ── REM-01·02·07 set_reminder
select is((select next_fire_at from public.set_reminder('a8100000-0000-0000-0000-000000000001', 'date', current_date + 30, 7)),
  :'want_date_fire'::timestamptz, 'REM-01: 날짜 기준 = (날짜 − 1주) 09:00 사용자 시간대');
select throws_like($$select public.set_reminder('a8100000-0000-0000-0000-000000000001', 'date', current_date - 1, 0)$$, '%REMINDER_IN_PAST%',
  'REM-02: 계산된 발송 시각이 지났으면 저장 불가');
select throws_like($$select public.set_reminder('a8100000-0000-0000-0000-000000000001', 'date', current_date + 1, 7)$$, '%REMINDER_IN_PAST%',
  'REM-02 경계: 내일인데 1주 전이면 이미 지남');
select throws_like($$select public.set_reminder('a8100000-0000-0000-0000-000000000001', 'date', current_date + 30, 2)$$, '%REMINDER_INVALID%',
  'REM-01: 시점은 당일·1일·3일·1주 전만');
select throws_like($$select public.set_reminder('a8100000-0000-0000-0000-000000000001', 'repeat', null, null, 10)$$, '%REMINDER_INVALID%',
  'REM-01: 반복은 매주·2주마다·매달만');
select results_eq($$select type, target_date, every_days, anchor_date, next_fire_at
    from public.set_reminder('a8100000-0000-0000-0000-000000000001', 'repeat', null, null, 7)$$,
  format($$select 'repeat'::text, null::date, 7, %L::date, %L::timestamptz$$, :'want_anchor', :'want_weekly_fire'),
  'REM-01·07: 반복으로 바꾸면 첫 발송 = 설정일 + 주기 09:00, 날짜 칸은 비움');
select is((select count(*) from public.reminders where item_id = 'a8100000-0000-0000-0000-000000000001'), 1::bigint, 'REM-01: 아이템당 알림 1개 (다시 설정하면 바꿔 씀)');
select throws_like($$select public.set_reminder('a8100000-0000-0000-0000-000000000003', 'repeat', null, null, 7)$$, '%REMINDER_ITEM_NOT_FOUND%',
  'RLS: 남의 아이템에는 알림을 걸 수 없다');
select throws_ok($$insert into public.reminders (item_id, user_id, type, every_days, next_fire_at)
    values ('a8100000-0000-0000-0000-000000000002', 'a8000000-0000-0000-0000-0000000000a1', 'repeat', 7, now() - interval '1 day')$$,
  '42501', null, 'REM-02: 발송 시각을 직접 넣을 수 없다 (set_reminder로만)');
select lives_ok($$select public.set_reminder('a8100000-0000-0000-0000-000000000002', 'date', current_date + 10, 0)$$, '두 번째 아이템 알림');
delete from public.reminders where item_id = 'a8100000-0000-0000-0000-000000000002';
select is((select count(*) from public.reminders where item_id = 'a8100000-0000-0000-0000-000000000002'), 0::bigint, 'REM-07: 알림 끄기 = 삭제');

-- 뉴욕 사용자: 그 사람의 09:00
set local request.jwt.claims to '{"sub":"a8000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is((select next_fire_at from public.set_reminder('a8100000-0000-0000-0000-000000000003', 'date', current_date + 30, 1)),
  :'want_ny_fire'::timestamptz, 'REM-01: 발송 시각은 사용자 시간대(뉴욕) 09:00');
select is_empty($$select 1 from public.reminders where user_id = 'a8000000-0000-0000-0000-0000000000a1'$$, 'RLS: 다른 사용자의 알림은 안 보인다');
select throws_ok($$select * from public.claim_due_reminders()$$, '42501', null, '권한: 로그인 사용자는 발송 클레임을 부를 수 없다');

-- ── REM-03·04 발송 클레임 (서버)
reset role;
-- 날짜 기준 알림을 지난 시각으로 (서버가 그 시각을 지나 깨어남)
insert into public.reminders (item_id, user_id, type, target_date, lead_days, next_fire_at)
  values ('a8100000-0000-0000-0000-000000000002', 'a8000000-0000-0000-0000-0000000000a1', 'date', current_date, 0, now() - interval '5 minutes');
update public.reminders set anchor_date = (now() at time zone 'Asia/Seoul')::date - 70, next_fire_at = now() - interval '50 days'
  where item_id = 'a8100000-0000-0000-0000-000000000001'; -- 반복(매주)이 50일 동안 멈춰 있었다
select results_eq($$select item_title, reminder_type from public.claim_due_reminders() order by item_title$$,
  $$values ('전시 예약'::text, 'date'::text), ('제주 항공권', 'repeat')$$, 'REM-03: 지난 알림을 가져간다 (반복도 밀린 만큼이 아니라 1회)');
select is_empty($$select 1 from public.claim_due_reminders()$$, 'REM-04: 다시 돌아도 같은 알림은 다시 나가지 않는다');
select is((select count(*) from public.reminder_deliveries where user_id = 'a8000000-0000-0000-0000-0000000000a1'), 2::bigint, 'REM-04: 발송 기록 2건');
select ok((select fired from public.reminders where item_id = 'a8100000-0000-0000-0000-000000000002'), 'REM-03: 날짜 기준은 발송 후 fired');
-- 기준일 = 서울 오늘 − 70일(7의 배수) → 회차는 서울 오늘 09:00 또는 그다음 주. 지금보다 뒤인 첫 회차
select is((select next_fire_at from public.reminders where item_id = 'a8100000-0000-0000-0000-000000000001'),
  (select case when x > now() then x else x + interval '7 days' end
     from (select (((now() at time zone 'Asia/Seoul')::date + time '09:00') at time zone 'Asia/Seoul') as x) t),
  'REM-04: 반복은 밀린 회차를 건너뛰고 지금 이후 첫 회차(기준일 + 7k일 09:00)로 점프');
-- 기록은 남겼는데 갱신 전에 멈춘 경우: 다시 돌면 같은 시각은 기록하지 않고 다음으로만
update public.reminders set fired = false where item_id = 'a8100000-0000-0000-0000-000000000002';
select is_empty($$select 1 from public.claim_due_reminders()$$, 'REM-04: 같은 (알림, 시각)이 이미 기록돼 있으면 다시 보내지 않는다');
select ok((select fired from public.reminders where item_id = 'a8100000-0000-0000-0000-000000000002'), 'REM-04: 그래도 상태는 정리(fired)');
update public.reminders set enabled = false, fired = false, next_fire_at = now() - interval '1 minute' where item_id = 'a8100000-0000-0000-0000-000000000002';
select is_empty($$select 1 from public.claim_due_reminders()$$, '꺼진 알림은 가져가지 않는다');

-- ── NOTE-10 노트 활동 푸시 묶음
insert into public.notes (id, owner_id, title) values ('a8200000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-0000000000a1', '제주 3박 4일');
insert into public.note_members (note_id, user_id, role, push_enabled) values
  ('a8200000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-0000000000a3', 'member', true),
  ('a8200000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-0000000000a2', 'member', false);
-- 지수가 항목 2개 추가, 서울(소유자)이 댓글 1개 + 좋아요(푸시 대상 아님)
insert into public.note_items (id, note_id, title, added_by) values
  ('a8300000-0000-0000-0000-000000000001', 'a8200000-0000-0000-0000-000000000001', '흑돼지 맛집', 'a8000000-0000-0000-0000-0000000000a3'),
  ('a8300000-0000-0000-0000-000000000002', 'a8200000-0000-0000-0000-000000000001', '렌터카', 'a8000000-0000-0000-0000-0000000000a3');
insert into public.note_comments (note_item_id, user_id, body) values ('a8300000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-0000000000a1', '여기 가자');
insert into public.note_item_likes (note_item_id, user_id) values ('a8300000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-0000000000a1');

create temp table first_claim as select * from public.claim_note_pushes();
select results_eq($$select user_id, actor_names, activity_count, last_type, last_title from first_claim order by user_id$$,
  $$values ('a8000000-0000-0000-0000-0000000000a1'::uuid, array['지수']::text[], 2, 'item_added'::text, '렌터카'::text),
           ('a8000000-0000-0000-0000-0000000000a3'::uuid, array['서울']::text[], 1, 'commented'::text, '흑돼지 맛집'::text)$$,
  'NOTE-10: 다른 멤버의 항목 추가·댓글만 (내 활동·좋아요 제외), 받는 사람마다 묶음');
select is_empty($$select 1 from first_claim where user_id = 'a8000000-0000-0000-0000-0000000000a2'$$, 'NOTE-10: 노트별 알림을 끈 멤버는 받지 않는다');
select is((select note_title from first_claim limit 1), '제주 3박 4일', 'NOTE-10: 노트 이름');

-- 10분 안의 새 활동은 다음 묶음으로
insert into public.note_items (note_id, title, added_by) values ('a8200000-0000-0000-0000-000000000001', '오름', 'a8000000-0000-0000-0000-0000000000a3');
select is_empty($$select 1 from public.claim_note_pushes() where user_id = 'a8000000-0000-0000-0000-0000000000a1'$$,
  'NOTE-10: 10분 안에는 다시 보내지 않는다 (묶음)');
-- 10분이 지나면 그 사이 활동만 (이미 보낸 활동은 다시 넣지 않음)
update public.note_push_state set last_sent_at = now() - interval '11 minutes';
select results_eq($$select activity_count, last_title from public.claim_note_pushes() where user_id = 'a8000000-0000-0000-0000-0000000000a1'$$,
  $$values (1, '오름'::text)$$, 'NOTE-10: 10분 뒤 다음 묶음은 그 사이 새 활동만');
update public.note_push_state set last_sent_at = now() - interval '11 minutes';
select is_empty($$select 1 from public.claim_note_pushes()$$, 'NOTE-10: 새 활동이 없으면 보내지 않는다');
-- 10분 경계
insert into public.note_items (note_id, title, added_by) values ('a8200000-0000-0000-0000-000000000001', '우도', 'a8000000-0000-0000-0000-0000000000a3');
update public.note_push_state set last_sent_at = now() - interval '9 minutes 59 seconds';
select is_empty($$select 1 from public.claim_note_pushes() where user_id = 'a8000000-0000-0000-0000-0000000000a1'$$,
  'NOTE-10 경계: 지난 푸시 9분 59초 뒤면 아직 묶는 중');
update public.note_push_state set last_sent_at = now() - interval '10 minutes';
select results_eq($$select activity_count, last_title from public.claim_note_pushes() where user_id = 'a8000000-0000-0000-0000-0000000000a1'$$,
  $$values (1, '우도'::text)$$, 'NOTE-10 경계: 정확히 10분이면 보낸다');
-- 들어오기 전 활동은 보내지 않는다 (가입 시각부터)
insert into public.note_items (note_id, title, added_by) values ('a8200000-0000-0000-0000-000000000001', '협재', 'a8000000-0000-0000-0000-0000000000a3');
insert into public.note_members (note_id, user_id, role, push_enabled, joined_at)
  values ('a8200000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-0000000000a4', 'member', true, clock_timestamp());
insert into public.note_items (note_id, title, added_by) values ('a8200000-0000-0000-0000-000000000001', '성산', 'a8000000-0000-0000-0000-0000000000a3');
update public.note_push_state set last_sent_at = now() - interval '10 minutes';
select results_eq($$select activity_count, last_title from public.claim_note_pushes() where user_id = 'a8000000-0000-0000-0000-0000000000a4'$$,
  $$values (1, '성산'::text)$$, 'NOTE-10: 새 멤버는 들어온 뒤의 활동만 받는다 (협재 제외)');
-- 삭제된 노트는 보내지 않는다
insert into public.note_items (note_id, title, added_by) values ('a8200000-0000-0000-0000-000000000001', '비자림', 'a8000000-0000-0000-0000-0000000000a3');
update public.notes set deleted_at = now() where id = 'a8200000-0000-0000-0000-000000000001';
update public.note_push_state set last_sent_at = now() - interval '10 minutes';
select is_empty($$select 1 from public.claim_note_pushes()$$, 'NOTE-10: 삭제된 노트의 활동은 보내지 않는다');
select throws_ok($$set local role authenticated; select * from public.claim_note_pushes()$$, '42501', null, '권한: 로그인 사용자는 노트 푸시 클레임을 부를 수 없다');
reset role;

-- ── 스케줄·권한
select is((select command from cron.job where jobname = 'moa-dispatch-notifications' and schedule = '* * * * *'),
  'select public.run_dispatch()', 'REM-03: 1분마다 run_dispatch 실행이 등록돼 있다');
-- Vault에 주소·비밀값이 없으면 요청하지 않는다 (로컬 시드 값은 이 트랜잭션 안에서만 지운다)
delete from vault.secrets where name in ('moa_dispatch_url', 'moa_dispatch_secret');
select count(*) as q_before from net.http_request_queue \gset
select lives_ok($$select public.run_dispatch()$$, 'REM-03: 주소·비밀값이 없어도 오류 없이 끝난다');
select is((select count(*) from net.http_request_queue), :'q_before'::bigint, 'REM-03: Vault에 주소·비밀값이 없으면 요청하지 않는다');
-- 있으면 그 주소로 비밀값 헤더를 붙여 POST (pg_net 대기열 — 커밋 전이라 실제로 나가지 않는다)
do $$
begin
  perform vault.create_secret('http://dispatch.test/functions/v1/dispatch_notifications', 'moa_dispatch_url');
  perform vault.create_secret('pgtap-secret', 'moa_dispatch_secret');
  perform public.run_dispatch();
end $$;
select results_eq($$select method::text, headers->>'x-dispatch-secret' from net.http_request_queue
    where url = 'http://dispatch.test/functions/v1/dispatch_notifications'$$,
  $$values ('POST'::text, 'pgtap-secret'::text)$$, 'REM-03: Vault의 주소로 비밀값 헤더(x-dispatch-secret)를 붙여 POST한다');
select ok(not has_function_privilege('authenticated', 'public.run_dispatch()', 'execute')
          and not has_function_privilege('anon', 'public.set_reminder(uuid, text, date, int, int)', 'execute'),
  '권한: 실행 함수는 서버 전용, 알림 설정은 로그인 사용자만');

select * from finish();
rollback;
