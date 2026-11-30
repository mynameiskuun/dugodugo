-- M2: 앱 내 아이템 CRUD (ITEM-01/06/07, RECORD-01, SHARE-07)

-- SHARE-07: 오프라인 대기열은 user_id를 보내지 않아도 된다 (서버가 토큰의 사용자로 채움).
-- 다른 사람 id를 명시하면 RLS(items_own with check)가 거부한다.
alter table public.items alter column user_id set default auth.uid();

-- RECORD-01: 완료 상태와 완료 날짜는 함께 움직인다 (완료 = 날짜 있음, 취소 = 날짜 없음)
alter table public.items
  add constraint items_done_at_consistent check ((is_done and done_at is not null) or (not is_done and done_at is null));
