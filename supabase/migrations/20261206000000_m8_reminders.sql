-- M8 알림 (PRD 7.13 REM-01~09) + 노트 활동 푸시 (NOTE-10)
-- 테이블(reminders·reminder_deliveries·push_tokens)은 M1에 있다. 여기서 더하는 것:
--   1) 발송 시각 계산 (사용자 시간대 09:00). 반복은 기준일(anchor_date)에서 매번 다시 계산 — "매달"은 달력 기준, 말일 보정(1/31→2/28→3/31)
--   2) RPC set_reminder — 알림은 이것으로만 만들고 바꾼다(앱이 발송 시각을 임의로 넣지 못하게 직접 insert·update 권한을 거둔다)
--   3) 발송 클레임 claim_due_reminders — 발송 기록 (reminder_id, fire_at) 유니크로 1회만(REM-04), 날짜 기준은 fired, 반복은 다음 미래 시각
--   4) 노트 활동 푸시 클레임 claim_note_pushes — (노트, 멤버)별 10분에 한 번 묶음, 노트별 알림 끄기(push_enabled)
--   5) 웹 푸시 구독 칸(push_tokens.p256dh·auth), pg_cron 1분 주기 → Edge Function dispatch_notifications (주소·비밀값은 Vault)
-- 결정(2026-12-01): Web Push + VAPID(직접 생성 키), 이메일 대체는 나중, 매달은 달력 기준.

-- ─────────────────────────────────────────────────────────────
-- 0) 칸
-- ─────────────────────────────────────────────────────────────
alter table public.reminders add column anchor_date date; -- 반복 알림의 기준일(설정한 날, 사용자 시간대). 없으면(M8 전 행) 생성일로 대신
alter table public.push_tokens add column p256dh text, add column auth text; -- 웹 푸시 구독 키 (token = endpoint)

-- 알림은 set_reminder로만 만들고 바꾼다 (조회·삭제(끄기)는 그대로)
revoke insert, update on public.reminders from authenticated;

-- 노트 활동 푸시 상태 (서버 전용): 보낸 시각(10분 제한) + 마지막으로 포함한 활동 시각(다음 묶음의 시작점 — 같은 활동을 두 번 보내지 않게)
create table public.note_push_state (
  note_id uuid not null references public.notes on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  last_sent_at timestamptz not null,
  last_activity_at timestamptz not null,
  primary key (note_id, user_id)
);
alter table public.note_push_state enable row level security;
revoke all on public.note_push_state from public, anon, authenticated;
grant select, insert, update, delete on public.note_push_state to service_role;

-- ─────────────────────────────────────────────────────────────
-- 1) 발송 시각 계산
-- ─────────────────────────────────────────────────────────────
-- 그 날짜의 09:00 (사용자 시간대) → 절대 시각
create or replace function public.reminder_local_9am(d date, tz text)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (d + time '09:00') at time zone tz;
$$;

-- 반복 k번째 발송 시각: 매주·2주는 기준일 + 주기×k, 매달은 기준일 + k개월(말일 보정 — 기준일에서 매번 다시 계산해 날짜가 밀리지 않음)
create or replace function public.reminder_repeat_at(anchor date, every_days int, k int, tz text)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select public.reminder_local_9am(
    case when every_days = 30 then (anchor + make_interval(months => k))::date else anchor + every_days * k end, tz);
$$;

-- 반복: after 이후의 첫 발송 시각 (서버가 멈췄다 복구돼도 지난 회차는 건너뛰고 다음 미래 시각으로 — REM-04)
create or replace function public.reminder_next_repeat(anchor date, every_days int, tz text, after timestamptz)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare
  local_today date := (after at time zone tz)::date;
  k int;
  t timestamptz;
begin
  k := case when every_days = 30
         then greatest(1, (extract(year from age(local_today, anchor)) * 12 + extract(month from age(local_today, anchor)))::int)
         else greatest(1, (local_today - anchor) / every_days) end;
  loop
    t := public.reminder_repeat_at(anchor, every_days, k, tz);
    exit when t > after;
    k := k + 1;
  end loop;
  return t;
end;
$$;

-- REM-01·02 설정값 → (기준일, 첫 발송 시각). "지금"을 인자로 받아 고정 시각으로 테스트한다 (set_reminder는 now()로 부른다)
-- 날짜 기준: (날짜 − 시점) 09:00, 그 시각이 지금 이전이거나 같으면 REMINDER_IN_PAST. 반복: 기준일 = 사용자 시간대의 오늘, 첫 발송 = 기준일 + 주기 09:00
create or replace function public.reminder_plan(
  p_type text, p_target date, p_lead int, p_every int, p_tz text, p_at timestamptz,
  out o_anchor date, out o_fire timestamptz
)
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_type = 'date' then
    if p_target is null or p_lead is null or p_lead not in (0, 1, 3, 7) or p_every is not null then
      raise exception 'REMINDER_INVALID: 날짜와 시점(당일·1일·3일·1주 전)을 골라 주세요' using errcode = 'check_violation';
    end if;
    o_anchor := null;
    o_fire := public.reminder_local_9am(p_target - p_lead, p_tz);
    if o_fire <= p_at then
      raise exception 'REMINDER_IN_PAST: 알림 시각이 이미 지났어요' using errcode = 'check_violation';
    end if;
  elsif p_type = 'repeat' then
    if p_every is null or p_every not in (7, 14, 30) or p_target is not null or p_lead is not null then
      raise exception 'REMINDER_INVALID: 반복 주기(매주·2주마다·매달)를 골라 주세요' using errcode = 'check_violation';
    end if;
    o_anchor := (p_at at time zone p_tz)::date; -- 설정한 날 (사용자 시간대)
    o_fire := public.reminder_repeat_at(o_anchor, p_every, 1, p_tz); -- 첫 발송 = 설정일 + 주기
  else
    raise exception 'REMINDER_INVALID: 알림 방식을 골라 주세요' using errcode = 'check_violation';
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 2) REM-01·02·07 알림 설정 (아이템당 1개, 다시 설정하면 바꿔 씀)
-- ─────────────────────────────────────────────────────────────
create or replace function public.set_reminder(
  item_id uuid,
  type text,
  target_date date default null,
  lead_days int default null,
  every_days int default null
)
returns public.reminders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_tz text;
  v_fire timestamptz;
  v_anchor date;
  r public.reminders;
begin
  if v_uid is null or not exists (select 1 from public.items i where i.id = set_reminder.item_id and i.user_id = v_uid) then
    raise exception 'REMINDER_ITEM_NOT_FOUND: 항목을 찾을 수 없어요' using errcode = 'no_data_found';
  end if;
  select p.timezone into v_tz from public.profiles p where p.id = v_uid;

  select pl.o_anchor, pl.o_fire into v_anchor, v_fire
  from public.reminder_plan(set_reminder.type, set_reminder.target_date, set_reminder.lead_days, set_reminder.every_days, v_tz, now()) pl;

  insert into public.reminders (item_id, user_id, type, target_date, lead_days, every_days, anchor_date, next_fire_at, fired, enabled)
  values (set_reminder.item_id, v_uid, set_reminder.type, set_reminder.target_date, set_reminder.lead_days, set_reminder.every_days, v_anchor, v_fire, false, true)
  on conflict on constraint reminders_item_id_key do update set -- (item_id)는 인자 이름과 겹쳐 모호해진다
    type = excluded.type, target_date = excluded.target_date, lead_days = excluded.lead_days, every_days = excluded.every_days,
    anchor_date = excluded.anchor_date, next_fire_at = excluded.next_fire_at, fired = false, enabled = true
  returning * into r;
  return r;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 3) REM-03·04 발송할 알림 가져가기 (서버 전용 — Edge Function이 service_role로 부른다)
-- 발송 기록을 먼저 남기고(유니크 → 두 번 돌아도 1회), 날짜 기준은 fired, 반복은 다음 미래 시각으로.
-- 동시에 두 번 돌아도 같은 알림을 잡지 않게 skip locked
-- ─────────────────────────────────────────────────────────────
create or replace function public.claim_due_reminders(max_count int default 200)
returns table (delivery_id uuid, user_id uuid, item_id uuid, item_title text, fire_at timestamptz, reminder_type text, target_date date, lead_days int, every_days int)
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_id uuid;
begin
  for r in
    select rm.*, coalesce(p.timezone, 'Asia/Seoul') as tz, i.title as title
    from public.reminders rm
    join public.profiles p on p.id = rm.user_id
    left join public.items i on i.id = rm.item_id
    where rm.enabled and not rm.fired and rm.next_fire_at <= now()
    order by rm.next_fire_at
    limit greatest(coalesce(max_count, 200), 1)
    for update of rm skip locked
  loop
    v_id := null;
    insert into public.reminder_deliveries (reminder_id, user_id, item_id, fire_at, reason)
    values (r.id, r.user_id, r.item_id, r.next_fire_at, r.type)
    on conflict on constraint reminder_deliveries_reminder_id_fire_at_key do nothing
    returning id into v_id;

    if r.type = 'date' then
      update public.reminders x set fired = true where x.id = r.id;
    else
      update public.reminders x
      set next_fire_at = public.reminder_next_repeat(coalesce(r.anchor_date, (r.created_at at time zone r.tz)::date), r.every_days, r.tz, now())
      where x.id = r.id;
    end if;

    if v_id is not null then
      delivery_id := v_id; user_id := r.user_id; item_id := r.item_id;
      item_title := coalesce(r.title, '제목 없는 항목'); fire_at := r.next_fire_at; reminder_type := r.type;
      target_date := r.target_date; lead_days := r.lead_days; every_days := r.every_days; -- 푸시 문구용
      return next;
    end if;
  end loop;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 4) NOTE-10 노트 활동 푸시 묶음 (서버 전용)
-- 다른 멤버의 항목 추가·댓글이 있으면, (노트, 받는 사람)마다 10분에 한 번만 모아서 보낸다.
-- 처음 활동은 다음 실행(1분 안)에 바로 가고, 그 뒤 10분 동안의 활동은 다음 묶음으로. 노트별 알림을 끈 멤버(push_enabled=false)는 제외
-- ─────────────────────────────────────────────────────────────
create or replace function public.claim_note_pushes(window_minutes int default 10)
returns table (note_id uuid, user_id uuid, note_title text, actor_names text[], activity_count int, last_type text, last_title text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 두 번 동시에 돌면 같은 묶음을 두 번 보내지 않게 한 줄로 세운다
  perform pg_advisory_xact_lock(hashtextextended('claim_note_pushes', 0));
  return query
  with candidates as (
    select m.note_id, m.user_id, coalesce(s.last_activity_at, m.joined_at) as since
    from public.note_members m
    join public.notes n on n.id = m.note_id and n.deleted_at is null
    left join public.note_push_state s on s.note_id = m.note_id and s.user_id = m.user_id
    where m.push_enabled
      and (s.last_sent_at is null or s.last_sent_at <= now() - make_interval(mins => greatest(window_minutes, 1)))
  ),
  acts as (
    select c.note_id, c.user_id, a.actor_id, a.type, a.payload, a.created_at, a.id
    from candidates c
    join public.note_activities a on a.note_id = c.note_id
    where a.created_at > c.since and a.actor_id <> c.user_id and a.type in ('item_added', 'commented')
  ),
  grouped as (
    select g.note_id, g.user_id,
      (select array_agg(p.display_name order by x.latest desc)
         from (select a2.actor_id, max(a2.created_at) as latest from acts a2
               where a2.note_id = g.note_id and a2.user_id = g.user_id group by a2.actor_id) x
         join public.profiles p on p.id = x.actor_id) as actor_names,
      count(*)::int as activity_count,
      max(g.created_at) as last_at,
      (array_agg(g.type order by g.created_at desc, g.id desc))[1] as last_type,
      (array_agg(g.payload->>'title' order by g.created_at desc, g.id desc))[1] as last_title
    from acts g
    group by g.note_id, g.user_id
  ),
  saved as (
    insert into public.note_push_state (note_id, user_id, last_sent_at, last_activity_at)
    select gr.note_id, gr.user_id, now(), gr.last_at from grouped gr
    on conflict on constraint note_push_state_pkey do update
      set last_sent_at = excluded.last_sent_at, last_activity_at = excluded.last_activity_at
    returning 1
  )
  select gr.note_id, gr.user_id, n.title, gr.actor_names, gr.activity_count, gr.last_type, gr.last_title
  from grouped gr join public.notes n on n.id = gr.note_id;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 5) 1분 주기 실행: pg_cron → pg_net → Edge Function dispatch_notifications
-- 주소·비밀값은 Vault(이름: moa_dispatch_url, moa_dispatch_secret)에 둔다 — 저장소에 남기지 않는다. 없으면 아무것도 안 함
-- ─────────────────────────────────────────────────────────────
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

create or replace function public.run_dispatch()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'moa_dispatch_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'moa_dispatch_secret';
  if v_url is null or v_secret is null then
    return; -- 아직 설정 전 (docs/deploy-staging.md)
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dispatch-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;

select cron.schedule('moa-dispatch-notifications', '* * * * *', 'select public.run_dispatch()');

-- ─────────────────────────────────────────────────────────────
-- 권한
-- ─────────────────────────────────────────────────────────────
revoke all on function public.reminder_local_9am(date, text), public.reminder_repeat_at(date, int, int, text),
  public.reminder_next_repeat(date, int, text, timestamptz), public.reminder_plan(text, date, int, int, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.reminder_local_9am(date, text), public.reminder_repeat_at(date, int, int, text),
  public.reminder_next_repeat(date, int, text, timestamptz), public.reminder_plan(text, date, int, int, text, timestamptz) to service_role;

revoke all on function public.set_reminder(uuid, text, date, int, int) from public, anon, authenticated, service_role;
grant execute on function public.set_reminder(uuid, text, date, int, int) to authenticated;

revoke all on function public.claim_due_reminders(int), public.claim_note_pushes(int), public.run_dispatch()
  from public, anon, authenticated, service_role;
grant execute on function public.claim_due_reminders(int), public.claim_note_pushes(int) to service_role;
