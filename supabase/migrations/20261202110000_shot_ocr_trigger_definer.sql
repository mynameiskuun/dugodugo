-- 결함 수정 (M5-1 item_shots_sync_ocr): 계정 삭제가 실패하던 문제.
-- Auth 관리 API로 사용자를 지우면 auth.users → profiles → items → item_shots 로 연쇄 삭제되는데,
-- 이 연쇄는 Auth 전용 역할(supabase_auth_admin)로 실행된다. 트리거가 호출자 권한(security invoker)으로
-- public.items를 UPDATE하려 해 권한 오류 → "Database error deleting user". 스크린샷이 있는 사용자는 탈퇴(AUTH-04)도 실패한다.
--
-- security definer로 바꾼다. 안전한 이유: 이 함수는 방금 바뀐 item_shots 행이 가리키는 아이템의 ocr_text(파생값)만 다시 계산한다.
-- 그 행의 변경 자체는 이미 호출자의 RLS·권한 검사를 통과했다. 다른 아이템·다른 열은 건드리지 않는다.
-- (search_path 고정, API로는 실행 불가 — 008 테스트)
create or replace function public.item_shots_sync_ocr()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
begin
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

revoke all on function public.item_shots_sync_ocr() from public, anon, authenticated, service_role;
