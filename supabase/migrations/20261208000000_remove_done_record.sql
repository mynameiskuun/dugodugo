-- 해봤어요(RECORD-01) 기능 삭제 (2026-12-03 사용자 결정, PRD 15장)
-- 아이템의 완료 표시(is_done·done_at)와 그 제약, 검색의 '완료만' 필터(done_only)를 없앤다.
-- 검색 함수는 인자 목록이 바뀌므로 create or replace가 아니라 지우고 다시 만든다(인자 목록이 함수 이름의 일부).
-- SEARCH-03 필터는 카테고리·알림 있음 두 가지. 둘 중 하나라도 켜면 공유 노트 결과는 제외(기존 결정 유지).

drop function if exists public.search(text, uuid, boolean, boolean, int, int);

create function public.search(
  q text,
  category_id uuid default null,
  has_reminder boolean default false,
  "limit" int default 30,
  "offset" int default 0
)
returns table (
  kind text,
  id uuid,
  title text,
  matched_field text,
  note_id uuid,
  note_title text,
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  with params as (
    select
      -- LIKE 특수문자(\ % _)는 글자 그대로 찾는다
      '%' || replace(replace(replace(btrim(search.q), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat,
      (select auth.uid()) as uid,
      (search.category_id is not null or coalesce(search.has_reminder, false)) as filtered,
      least(greatest(coalesce(search."limit", 30), 1), 50) as lim,
      greatest(coalesce(search."offset", 0), 0) as off
    where char_length(btrim(coalesce(search.q, ''))) >= 1
  ),
  item_hits as (
    select
      'item'::text as kind, i.id, i.title,
      case
        when i.title ilike p.pat then 'title'
        when c.name ilike p.pat then 'category'
        when i.memo ilike p.pat then 'memo'
        else 'ocr'
      end as matched_field,
      null::uuid as note_id, null::text as note_title, i.created_at
    from params p
    join public.items i on i.user_id = p.uid
    left join public.categories c on c.id = i.category_id
    where i.status = 'ready'
      and i.deleted_at is null
      and (search.category_id is null or i.category_id = search.category_id)
      and (not coalesce(search.has_reminder, false)
           or exists (select 1 from public.reminders r where r.item_id = i.id and r.enabled and not r.fired))
      and (i.title ilike p.pat or c.name ilike p.pat or i.memo ilike p.pat or i.ocr_text ilike p.pat)
  ),
  my_notes as (
    select n.id, n.title, n.memo, n.created_at
    from params p
    join public.note_members m on m.user_id = p.uid
    join public.notes n on n.id = m.note_id and n.deleted_at is null
    where not p.filtered
  ),
  note_hits as (
    select 'note'::text, n.id, n.title,
      case when n.title ilike p.pat then 'note_title' else 'note_memo' end,
      n.id, n.title, n.created_at
    from params p, my_notes n
    where n.title ilike p.pat or n.memo ilike p.pat
  ),
  note_item_hits as (
    select 'note_item'::text, ni.id, ni.title,
      case when ni.title ilike p.pat then 'note_item_title' else 'note_comment' end,
      n.id, n.title, ni.created_at
    from params p, my_notes n
    join public.note_items ni on ni.note_id = n.id
    where ni.title ilike p.pat
       or exists (select 1 from public.note_comments nc where nc.note_item_id = ni.id and nc.body ilike p.pat)
  ),
  hits as (
    select * from item_hits
    union all select * from note_hits
    union all select * from note_item_hits
  )
  select h.kind, h.id, h.title, h.matched_field, h.note_id, h.note_title, h.created_at
  from hits h, params p
  order by
    case h.matched_field
      when 'title' then 1 when 'category' then 2 when 'memo' then 3 when 'ocr' then 4
      when 'note_title' then 5 when 'note_item_title' then 6 when 'note_memo' then 7 else 8
    end,
    h.created_at desc,
    h.id
  limit (select lim from params) offset (select off from params);
$$;

-- 다시 만든 함수도 로그인 사용자만 실행 (Supabase 새 기본값 — 자동 권한 없음, 008_table_grants 테스트가 목록 검사)
revoke all on function public.search(text, uuid, boolean, int, int) from public, anon, authenticated, service_role;
grant execute on function public.search(text, uuid, boolean, int, int) to authenticated;

alter table public.items drop constraint if exists items_done_at_consistent;
alter table public.items drop column if exists is_done;
alter table public.items drop column if exists done_at;
