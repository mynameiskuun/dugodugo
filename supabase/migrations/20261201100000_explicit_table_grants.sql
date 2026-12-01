-- 테이블·함수 권한을 명시적으로 부여한다.
--
-- 배경: 2026-05-30 이후 만든 Supabase 프로젝트(스테이징 포함)는 public 스키마의 새 테이블에
-- anon·authenticated·service_role 권한을 자동으로 주지 않는다(Data API 자동 노출 해제).
-- 2026-10-30부터는 기존 프로젝트에도 적용된다. M1·M2 마이그레이션은 자동 권한을 전제로
-- 필요 없는 권한만 revoke했기 때문에, 스테이징에서 authenticated가 profiles 조회부터
-- 42501(permission denied)로 막혔다. 로컬 CLI는 아직 자동 권한을 줘서 테스트가 통과했다.
--
-- 이 마이그레이션은 시작 상태(자동 권한 있음/없음)와 관계없이 같은 결과를 만든다.
--   1) 앞으로 만드는 객체의 기본 권한을 새 Supabase 기본값과 같게(없음) 맞춘다 → 로컬도 스테이징처럼 동작
--   2) 기존 테이블·함수 권한을 모두 회수한 뒤, RLS 정책(PRD 8장 RLS 요약, 7.12 권한표)에 맞는 것만 부여
--
-- 새 테이블·함수를 추가할 때는 같은 마이그레이션에서 grant를 명시해야 한다 (supabase/tests/008).

-- ─────────────────────────────────────────────────────────────
-- 1) 기본 권한: postgres가 public에 만드는 객체는 아무 역할에도 자동 부여하지 않는다
-- ─────────────────────────────────────────────────────────────
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, service_role;
-- 함수는 Postgres 내장 기본값으로 PUBLIC에 EXECUTE가 붙는다. 이 기본값은 스키마 단위로는 회수할 수 없어
-- (스키마 단위 기본 권한은 전역 기본값에 "추가"만 된다) 전역으로 회수한다.
-- 스테이징도 이 상태가 아니어서, 새 함수가 anon까지 RPC로 호출 가능해지는 것을 함께 막는다.
alter default privileges for role postgres
  revoke execute on functions from public;

-- ─────────────────────────────────────────────────────────────
-- 2) 기존 테이블: 전부 회수 후 명시 부여
--    (테이블 단위 revoke는 컬럼 단위 권한도 함께 회수하므로 컬럼 권한도 다시 준다)
--    TRUNCATE는 RLS를 우회하므로 authenticated에 주지 않는다.
-- ─────────────────────────────────────────────────────────────
revoke all on all tables in schema public from anon, authenticated, service_role;

-- 서버(Edge Function·pg_cron 발송 등)는 service_role로 RLS를 우회해 모든 테이블을 쓴다
grant all on all tables in schema public to service_role;

-- 개인 데이터: 본인만 전체 권한 (RLS *_own 정책)
grant select, insert, update, delete on
  public.categories,
  public.items,
  public.item_shots,
  public.dismissed_merges,
  public.reminders,
  public.push_tokens
  to authenticated;

-- profiles: 본인 생성·수정, 본인·노트 멤버 조회. 삭제는 계정 삭제(AUTH-04, 서버)로만
grant select, insert, update on public.profiles to authenticated;

-- 발송 기록: 본인 것 조회만. 기록은 서버(service_role)
grant select on public.reminder_deliveries to authenticated;

-- notes: 멤버 조회, 소유자 생성·삭제. 수정은 title 컬럼만 (memo는 update_note_memo RPC, M7)
grant select, insert, delete on public.notes to authenticated;
grant update (title) on public.notes to authenticated;

-- note_members: 멤버 조회, 나가기·내보내기. 추가는 트리거·accept_invite RPC(M7). 수정은 push_enabled만 (NOTE-10)
grant select, delete on public.note_members to authenticated;
grant update (push_enabled) on public.note_members to authenticated;

-- note_invites: 소유자 조회만. 생성·무효화는 create_invite RPC(M7)
grant select on public.note_invites to authenticated;

-- note_items·좋아요·댓글: 멤버 조회·추가·삭제, 수정 없음
grant select, insert, delete on
  public.note_items,
  public.note_item_likes,
  public.note_comments
  to authenticated;

-- 활동: 멤버 조회만. 기록은 트리거·RPC
grant select on public.note_activities to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 3) 기존 함수: RLS 헬퍼만 authenticated가 실행. 트리거 함수는 API로 호출할 수 없다
--    (트리거 실행에는 EXECUTE 권한이 필요 없다. service_role은 RLS를 우회해 헬퍼가 필요 없다)
-- ─────────────────────────────────────────────────────────────
revoke all on all functions in schema public from public, anon, authenticated, service_role;

grant execute on function
  public.is_note_member(uuid),
  public.is_note_owner(uuid),
  public.note_id_of_item(uuid),
  public.shares_note_with(uuid)
  to authenticated;
