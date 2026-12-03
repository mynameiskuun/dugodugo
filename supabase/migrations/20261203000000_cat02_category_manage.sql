-- CAT-02 카테고리 추가·이름 변경·순서 변경·삭제 (PRD 7장): "이름 1~10자, 중복 불가, 최대 30개. 삭제 시 해당 아이템은 미분류로"
-- 이미 있는 것: 이름 1~10자(check), 사용자별 이름 중복 불가(unique), 삭제 시 미분류(items 복합 FK on delete set null), 본인만(RLS categories_own)
-- 여기서 더하는 것:
--   1) 이름 앞뒤 공백 금지(탭·줄바꿈·전각 공백 포함) — '  ' 같은 빈 이름·' 여행'과 '여행'의 중복 우회를 막는다
--   2) 사용자당 최대 30개 (insert 트리거, 같은 사용자의 동시 추가는 advisory lock으로 직렬화)
--   3) 새 카테고리의 순서는 맨 뒤 (sort_order를 비워 보내면 트리거가 채운다)
--   4) 순서 변경 RPC reorder_categories — 한 트랜잭션으로 전체 순서를 바꾼다

-- btrim은 ASCII 공백만 지운다 → 탭·줄바꿈·전각 공백(U+3000)·NBSP·BOM도 앞뒤에 올 수 없게 정규식으로 (공백만 있는 이름도 여기서 걸린다)
alter table public.categories
  add constraint categories_name_trimmed check (name !~ '^[[:space:]\u00a0\u3000\ufeff]|[[:space:]\u00a0\u3000\ufeff]$');

create or replace function public.categories_before_insert()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- 같은 사용자의 카테고리 추가를 한 줄로 세운다 (두 기기에서 동시에 30번째를 넣어 31개가 되는 것 방지)
  perform pg_advisory_xact_lock(hashtextextended('categories:' || new.user_id::text, 0));
  if (select count(*) from public.categories c where c.user_id = new.user_id) >= 30 then
    raise exception 'CATEGORY_LIMIT: 카테고리는 30개까지 만들 수 있어요' using errcode = 'check_violation';
  end if;
  if new.sort_order is null then
    new.sort_order := coalesce((select max(c.sort_order) + 1 from public.categories c where c.user_id = new.user_id), 0);
  end if;
  return new;
end;
$$;

create trigger categories_before_insert
before insert on public.categories
for each row execute function public.categories_before_insert();

-- 트리거 전용 함수는 API로 직접 호출할 수 없게 (008 테스트)
revoke all on function public.categories_before_insert() from public, anon, authenticated, service_role;

-- 순서 변경: ids = 내 카테고리 전체를 원하는 순서로. 서버 목록과 다르면(그 사이 다른 기기에서 추가·삭제) 거부해 순서가 꼬이지 않게
create or replace function public.reorder_categories(ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'CATEGORY_NOT_FOUND' using errcode = 'no_data_found';
  end if;
  -- 내 카테고리 행을 잠가 동시에 추가·삭제·다른 순서 변경과 섞이지 않게
  perform 1 from public.categories c where c.user_id = uid for update;
  if cardinality(ids) is distinct from (select count(distinct x)::int from unnest(ids) x)
     or (select array_agg(c.id order by c.id) from public.categories c where c.user_id = uid)
        is distinct from (select array_agg(x order by x) from unnest(ids) x) then
    raise exception 'CATEGORY_CHANGED: 카테고리 목록이 바뀌었어요. 다시 시도해 주세요' using errcode = 'serialization_failure';
  end if;
  update public.categories c
  set sort_order = o.ord - 1, updated_at = now()
  from unnest(ids) with ordinality as o(id, ord)
  where c.id = o.id and c.user_id = uid and c.sort_order is distinct from o.ord - 1;
end;
$$;

-- 새 함수: 로그인 사용자만 실행 (Supabase 새 기본값 — 자동 권한 없음, 008_table_grants 테스트가 목록 검사)
revoke all on function public.reorder_categories(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.reorder_categories(uuid[]) to authenticated;
