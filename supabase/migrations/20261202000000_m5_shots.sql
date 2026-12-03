-- M5 스크린샷 (SHOT-01·03·04, RULE-06)
-- 1) 아이템당 스크린샷 최대 10장 (SHOT-01) — 앱 UI와 별개로 DB가 강제
-- 2) storage_path는 {user_id}/{item_id}/{shot_id}.jpg 고정 (PRD 8장 Storage) — 다른 사람·다른 아이템 파일을 가리키지 못하게
-- 3) items.ocr_text = 장별 item_shots.ocr_text 합본 (SHOT-04 "이미지 추가·삭제마다 재계산") — 서버가 일관되게 맞춘다
-- 4) shots 버킷: JPEG만, 장당 3MB 이하 (앱이 긴 변 1600px·JPEG 80%로 줄여 올린다, SHOT-03)
--
-- 트리거 함수는 호출한 사용자 권한(security invoker)으로 돈다 → items·item_shots RLS(본인만)가 그대로 적용된다.
-- 트리거 실행에는 EXECUTE 권한이 필요 없으므로 API로는 호출할 수 없게 막아 둔다 (기본값도 자동 권한 없음).

-- ─────────────────────────────────────────────────────────────
-- 1·2) 장수 제한 + 경로 검사 (insert / item_id·storage_path 변경 시)
-- ─────────────────────────────────────────────────────────────
create or replace function public.item_shots_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  owner uuid;
begin
  -- 같은 아이템에 동시에 추가해도 10장을 넘지 않게 아이템 행을 잠근다 (RLS: 본인 아이템만 보이고 잠글 수 있다)
  select i.user_id into owner from public.items i where i.id = new.item_id for update;
  if owner is null then
    -- 보이지 않는(남의 것이거나 없는) 아이템: 여기서 판단하지 않고 RLS(42501)·외래 키가 거부하게 둔다
    return new;
  end if;

  if new.storage_path is distinct from owner::text || '/' || new.item_id::text || '/' || new.id::text || '.jpg' then
    raise exception 'SHOT_PATH_MISMATCH: storage_path must be {user_id}/{item_id}/{shot_id}.jpg'
      using errcode = 'check_violation';
  end if;

  if tg_op = 'INSERT' or new.item_id is distinct from old.item_id then
    if (select count(*) from public.item_shots s where s.item_id = new.item_id and s.id <> new.id) >= 10 then
      raise exception 'SHOT_LIMIT: 아이템당 스크린샷은 10장까지' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger item_shots_guard
before insert or update of item_id, storage_path on public.item_shots
for each row execute function public.item_shots_guard();

-- ─────────────────────────────────────────────────────────────
-- 3) items.ocr_text 합본 재계산 (장 순서대로, 빈 결과는 건너뜀)
-- ─────────────────────────────────────────────────────────────
create or replace function public.item_shots_sync_ocr()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  target uuid;
begin
  -- 영향받은 아이템(이동이면 양쪽)마다 합본을 다시 만든다.
  -- 보조 함수를 부르지 않고 여기서 직접 계산한다: 트리거 안에서 부르는 함수는 호출자에게 EXECUTE 권한이 필요하다
  foreach target in array array_remove(array[
    case when tg_op in ('UPDATE', 'DELETE') then old.item_id end,
    case when tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.item_id is distinct from old.item_id) then new.item_id end
  ], null)
  loop
    update public.items i
    set ocr_text = (
      select nullif(string_agg(btrim(s.ocr_text), E'\n' order by s.sort_order, s.created_at, s.id), '')
      from public.item_shots s
      where s.item_id = target and nullif(btrim(s.ocr_text), '') is not null
    )
    where i.id = target;
  end loop;
  return null;
end;
$$;

create trigger item_shots_sync_ocr
after insert or update of ocr_text, sort_order, item_id or delete on public.item_shots
for each row execute function public.item_shots_sync_ocr();

-- 트리거 전용 함수는 API로 호출할 수 없게 (008_table_grants 테스트가 함께 검사)
revoke all on function public.item_shots_guard() from public, anon, authenticated, service_role;
revoke all on function public.item_shots_sync_ocr() from public, anon, authenticated, service_role;

-- ─────────────────────────────────────────────────────────────
-- 4) shots 버킷 제한
-- ─────────────────────────────────────────────────────────────
update storage.buckets
set file_size_limit = 3145728, -- 3MB
    allowed_mime_types = array['image/jpeg']
where id = 'shots';
