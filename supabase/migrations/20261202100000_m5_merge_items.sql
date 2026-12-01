-- M5-2 CLIP-03 병합: merge_items(link_item_id, shot_item_id) (PRD 9장)
-- "트랜잭션. 스크린샷 레코드 이동, 메모 ' / ' 결합, 카테고리 비어 있으면 승계" + 제목이 비어 있으면 승계(2026-12-01 사용자 결정)
-- 링크 아이템을 남기고 스크린샷 아이템은 지운다.
--
-- Storage 파일은 SQL로 옮길 수 없다(storage.objects 직접 변경 금지). 앱이 먼저 파일을 새 경로
-- {user_id}/{link_item_id}/{shot_id}.jpg 로 **복사**한 뒤 이 함수를 부르고, 성공하면 옛 파일을 지운다 (features/merge/merge-api.ts).
-- 이 함수는 행의 storage_path를 새 경로로 바꾼다 (item_shots_guard가 경로 형식을 다시 검사).
--
-- shot_ids = 앱이 파일을 복사한 장 목록. 서버의 실제 장 목록과 다르면(그 사이 다른 기기가 장을 추가·삭제) MERGE_CHANGED로 거부한다
-- — 복사되지 않은 장의 행이 옮겨진 뒤 옛 폴더가 지워져 그 장을 잃는 것을 막는다.
--
-- security invoker: 호출한 사용자의 RLS가 그대로 적용된다 → 남의 아이템은 보이지 않아 MERGE_NOT_FOUND.

create or replace function public.merge_items(link_item_id uuid, shot_item_id uuid, shot_ids uuid[])
returns public.items
language plpgsql
set search_path = ''
as $$
declare
  link public.items;
  shot public.items;
  base int;
  moving int;
  combined_memo text;
begin
  if link_item_id = shot_item_id then
    raise exception 'MERGE_SAME_ITEM' using errcode = 'check_violation';
  end if;

  -- 두 아이템을 잠근다(동시에 다른 병합·수정이 끼어들지 않게). 항상 id 순서로 잠가 교착을 피한다
  perform 1 from public.items i where i.id in (link_item_id, shot_item_id) order by i.id for update;
  select * into link from public.items i where i.id = link_item_id;
  select * into shot from public.items i where i.id = shot_item_id;
  if link.id is null or shot.id is null then
    raise exception 'MERGE_NOT_FOUND' using errcode = 'no_data_found';
  end if;

  -- "링크만 있는 아이템"과 "스크린샷만 있는 아이템"만 합친다 (스크린샷 아이템의 링크를 잃지 않게)
  if link.url is null then
    raise exception 'MERGE_NOT_LINK_ITEM' using errcode = 'check_violation';
  end if;
  if shot.url is not null then
    raise exception 'MERGE_NOT_SHOT_ITEM' using errcode = 'check_violation';
  end if;

  -- 앱이 복사한 장과 지금 서버의 장이 같아야 한다 (잠근 뒤에 비교)
  if exists (
    (select s.id from public.item_shots s where s.item_id = shot_item_id
     except select unnest(coalesce(shot_ids, '{}'::uuid[])))
    union all
    (select unnest(coalesce(shot_ids, '{}'::uuid[]))
     except select s.id from public.item_shots s where s.item_id = shot_item_id)
  ) then
    raise exception 'MERGE_CHANGED: 스크린샷이 바뀌었어요. 다시 시도해 주세요' using errcode = 'serialization_failure';
  end if;

  select count(*) into moving from public.item_shots s where s.item_id = shot_item_id;
  if (select count(*) from public.item_shots s where s.item_id = link_item_id) + moving > 10 then
    raise exception 'SHOT_LIMIT: 합치면 스크린샷이 10장을 넘어요' using errcode = 'check_violation';
  end if;

  -- 1) 스크린샷 이동: 링크 아이템의 마지막 장 뒤로, 원래 순서대로. 경로도 새 폴더로
  select coalesce(max(s.sort_order) + 1, 0) into base from public.item_shots s where s.item_id = link_item_id;
  update public.item_shots s
  set item_id = link_item_id,
      storage_path = link.user_id::text || '/' || link_item_id::text || '/' || s.id::text || '.jpg',
      sort_order = base + o.rn - 1
  from (
    select x.id, row_number() over (order by x.sort_order, x.created_at, x.id) as rn
    from public.item_shots x
    where x.item_id = shot_item_id
  ) o
  where s.id = o.id;

  -- 2) 메모 결합(' / '), 500자 제한 안에서 자름
  combined_memo := nullif(concat_ws(' / ', nullif(btrim(link.memo), ''), nullif(btrim(shot.memo), '')), '');
  if char_length(combined_memo) > 500 then
    combined_memo := left(combined_memo, 500);
  end if;

  -- 3) 카테고리·제목은 링크 아이템이 비어 있을 때만 승계
  update public.items i
  set memo = combined_memo,
      category_id = coalesce(link.category_id, shot.category_id),
      title = coalesce(nullif(btrim(link.title), ''), shot.title)
  where i.id = link_item_id;

  -- 4) 스크린샷 아이템 삭제 (dismissed_merges 등은 cascade)
  delete from public.items i where i.id = shot_item_id;

  select * into link from public.items i where i.id = link_item_id;
  return link;
end;
$$;

-- 새 함수: 로그인 사용자만 실행 (Supabase 새 기본값 — 자동 권한 없음, 008_table_grants 테스트가 목록 검사)
revoke all on function public.merge_items(uuid, uuid, uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.merge_items(uuid, uuid, uuid[]) to authenticated;
