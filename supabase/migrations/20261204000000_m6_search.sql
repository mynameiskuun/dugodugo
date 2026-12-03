-- M6 검색 RPC (PRD 7.11 SEARCH-01~03, 9장 API `search`)
-- SEARCH-01 대상: 내 아이템의 제목·카테고리명·메모·ocr_text + 내가 멤버인 공유 노트의 노트 제목·노트 메모·항목 제목·댓글.
--           대소문자 무시, 부분 일치, 1글자부터. 제목 없는(pending) 아이템은 제외(ITEM-02).
-- SEARCH-02 결과마다 일치 필드. 여러 필드가 맞으면 제목 > 카테고리 > 메모 > OCR.
-- SEARCH-03 필터: 카테고리, 알림 있음, 완료만. 알림·완료 필터를 켜면 공유 노트 결과는 제외.
--           결정(2026-12-01, M6): 카테고리 필터도 내 카테고리 기준이라 공유 노트 결과는 제외한다.
-- 정렬(2026-12-01 결정): 일치 우선순위(제목 > 카테고리 > 메모 > OCR > 노트 제목 > 노트 항목 제목 > 노트 메모 > 댓글) → 최근 생성순.
-- 노트 제목·메모 일치는 kind = 'note'(id = 노트 id) — PRD 9장 출력(item | note_item)에 노트 단위 결과를 더했다.
--
-- security invoker: 호출한 사용자의 RLS가 그대로 적용된다(내 아이템, 멤버인 노트만). 성능을 위해 사용자 조건도 직접 건다.
-- RULE-02·04: 검색 대상은 사용자가 입력한 글과 사용자가 올린 스크린샷 OCR뿐 — og_title_suggestion(서버 메타데이터)은 넣지 않는다.

create or replace function public.search(
  q text,
  category_id uuid default null,
  has_reminder boolean default false,
  done_only boolean default false,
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
      (search.category_id is not null or coalesce(search.has_reminder, false) or coalesce(search.done_only, false)) as filtered,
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
      and (not coalesce(search.done_only, false) or i.is_done)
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

-- 새 함수: 로그인 사용자만 실행 (Supabase 새 기본값 — 자동 권한 없음, 008_table_grants 테스트가 목록 검사)
revoke all on function public.search(text, uuid, boolean, boolean, int, int) from public, anon, authenticated, service_role;
grant execute on function public.search(text, uuid, boolean, boolean, int, int) to authenticated;
