-- 테이블·함수 권한 명시 (PRD 8장 RLS 요약, 7.12 권한표, CLAUDE.md "권한은 서버 RLS로 강제")
-- 스테이징(새 Supabase 기본값: 자동 권한 없음)에서 authenticated가 profiles 조회부터 42501로 막힌 회귀를 막는다.
-- 로컬 CLI는 자동 권한을 주므로, 기대 권한을 정확히 단언해야 스테이징과 같은 상태임을 보장할 수 있다.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

-- ── authenticated: 테이블 단위 권한 (TRUNCATE·REFERENCES·TRIGGER 없음). 컬럼 단위는 아래 set_eq
select table_privs_are('public', 'categories', 'authenticated', array['SELECT','INSERT','UPDATE','DELETE'],
  'GRANT(PRD 8장) categories: 본인 데이터 전체 권한');
select table_privs_are('public', 'items', 'authenticated', array['SELECT','INSERT','UPDATE','DELETE'],
  'GRANT(PRD 8장) items: 본인 데이터 전체 권한');
select table_privs_are('public', 'item_shots', 'authenticated', array['SELECT','INSERT','UPDATE','DELETE'],
  'GRANT(PRD 8장) item_shots: 본인 데이터 전체 권한');
select table_privs_are('public', 'reminders', 'authenticated', array['SELECT','DELETE'],
  'GRANT(REM-01·02) reminders: 조회·끄기(삭제)만 — 만들기·바꾸기는 set_reminder로만 (발송 시각을 직접 넣지 못하게)');
select table_privs_are('public', 'note_push_state', 'authenticated', array[]::text[],
  'GRANT(NOTE-10) note_push_state: 서버 전용 (노트 푸시 묶음 상태)');
select table_privs_are('public', 'dismissed_merges', 'authenticated', array['SELECT','INSERT','UPDATE','DELETE'],
  'GRANT dismissed_merges: 본인 데이터 전체 권한');
select table_privs_are('public', 'push_tokens', 'authenticated', array['SELECT','INSERT','UPDATE','DELETE'],
  'GRANT push_tokens: 본인 데이터 전체 권한');
select table_privs_are('public', 'profiles', 'authenticated', array['SELECT','INSERT','UPDATE'],
  'GRANT(AUTH-02) profiles: 조회·생성·수정만 (삭제는 계정 삭제 AUTH-04로만)');
select table_privs_are('public', 'reminder_deliveries', 'authenticated', array['SELECT'],
  'GRANT reminder_deliveries: 조회만 (기록은 서버)');
select table_privs_are('public', 'notes', 'authenticated', array['SELECT','INSERT','DELETE'],
  'GRANT(PRD 8장) notes: 조회·생성·삭제 (수정은 title 컬럼만)');
select table_privs_are('public', 'note_members', 'authenticated', array['SELECT','DELETE'],
  'GRANT(PRD 8장) note_members: 조회·나가기/내보내기 (추가는 RPC)');
select table_privs_are('public', 'note_invites', 'authenticated', array['SELECT'],
  'GRANT note_invites: 조회만 (생성·무효화는 RPC)');
select table_privs_are('public', 'note_items', 'authenticated', array['SELECT','INSERT','DELETE'],
  'GRANT(PRD 8장) note_items: 조회·추가·빼기, 수정 없음');
select table_privs_are('public', 'note_item_shots', 'authenticated', array['SELECT','INSERT'],
  'GRANT note_item_shots: 조회·추가만 (수정·개별 삭제 없음 — 항목 빼기·노트 삭제로 연쇄 삭제)');
select table_privs_are('public', 'note_item_likes', 'authenticated', array['SELECT','INSERT','DELETE'],
  'GRANT(PRD 8장) note_item_likes: 조회·좋아요·취소, 수정 없음');
select table_privs_are('public', 'note_comments', 'authenticated', array['SELECT','INSERT','DELETE'],
  'GRANT(PRD 8장) note_comments: 조회·작성·삭제, 수정 없음');
select table_privs_are('public', 'note_activities', 'authenticated', array['SELECT'],
  'GRANT note_activities: 조회만 (기록은 트리거·RPC)');

-- 컬럼 단위 수정 권한
select column_privs_are('public', 'notes', 'title', 'authenticated', array['SELECT','INSERT','UPDATE'],
  'GRANT(PRD 8장) notes.title: 컬럼 단위 수정 허용 (memo는 RPC로만)');
select column_privs_are('public', 'note_members', 'push_enabled', 'authenticated', array['SELECT','UPDATE'],
  'GRANT(NOTE-10) note_members.push_enabled: 노트별 알림 끄기 컬럼 수정 허용');

-- 컬럼 단위로만 부여된 권한은 위 두 개뿐 (table_privs_are는 컬럼 권한을 보지 않는다).
-- 예: notes.memo_updated_by(NOTE-04), note_members.joined_at(AUTH-04 소유권 이전 순서)에 UPDATE가 붙으면 실패
select set_eq(
  $$select c.relname || '.' || a.attname || ':' || p
    from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    cross join unnest(array['SELECT','INSERT','UPDATE','REFERENCES']) p
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p','v','m','f')
      and has_column_privilege('authenticated', c.oid, a.attnum, p)
      and not has_table_privilege('authenticated', c.oid, p)$$,
  array['notes.title:UPDATE','note_members.push_enabled:UPDATE'],
  'GRANT(PRD 8장, NOTE-04, AUTH-04) authenticated: 컬럼 단위 권한은 notes.title·note_members.push_enabled 수정뿐'
);

-- ── 모든 public 테이블·뷰가 위 목록에 있다 (새 테이블·뷰를 추가하면 이 테스트도 갱신해야 한다)
select set_eq(
  $$select c.relname::text from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p','v','m','f')$$,
  array['categories','items','item_shots','reminders','dismissed_merges','push_tokens','profiles',
        'reminder_deliveries','notes','note_members','note_invites','note_items','note_item_shots','note_item_likes',
        'note_comments','note_activities','note_push_state'],
  'GRANT: public 테이블·뷰 목록이 권한 단언 대상과 일치'
);

-- ── anon: 어떤 테이블·뷰에도 테이블·컬럼 단위 권한 없음
select is_empty(
  $$select c.relname from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p','v','m','f')
      and (has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        or has_any_column_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES'))$$,
  'GRANT(PRD 8장) anon: 비로그인은 어떤 테이블·뷰에도 (컬럼 단위 포함) 접근 불가'
);

-- ── service_role: 모든 테이블에 읽기·쓰기 (서버 발송·계정 삭제 등)
select is_empty(
  $$select c.relname from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and not (has_table_privilege('service_role', c.oid, 'SELECT') and has_table_privilege('service_role', c.oid, 'INSERT')
           and has_table_privilege('service_role', c.oid, 'UPDATE') and has_table_privilege('service_role', c.oid, 'DELETE'))$$,
  'GRANT service_role: 모든 테이블에 SELECT·INSERT·UPDATE·DELETE'
);

-- ── 함수: authenticated는 RLS 헬퍼 4개만, anon은 아무것도 실행 불가
select set_eq(
  $$select p.proname::text from pg_proc p
    where p.pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', p.oid, 'EXECUTE')$$,
  array['is_note_member','is_note_owner','note_id_of_item','shares_note_with','merge_items','reorder_categories','search','create_invite','invite_info','accept_invite','update_note_memo','transfer_ownership','my_notes','set_reminder','note_shot_path_allowed'],
  'GRANT authenticated: RLS 헬퍼 + merge_items(CLIP-03)·reorder_categories(CAT-02)·search(SEARCH)·노트 RPC(M7)·노트 스크린샷 Storage 정책 헬퍼 만 실행 가능 (트리거 함수는 API로 호출 불가)'
);
select is_empty(
  $$select p.proname from pg_proc p
    where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'EXECUTE')$$,
  'GRANT anon: public 함수 실행 불가'
);

-- ── 기본 권한: 앞으로 만드는 테이블·함수는 자동 부여되지 않는다 (스테이징 기본값과 동일)
create table public.__grant_probe (id int);
create function public.__grant_probe_fn() returns int language sql as 'select 1';
create sequence public.__grant_probe_seq;
select is_empty(
  $$select r.rolname from pg_roles r
    where r.rolname in ('anon','authenticated','service_role')
      and (has_table_privilege(r.oid, 'public.__grant_probe', 'SELECT')
        or has_table_privilege(r.oid, 'public.__grant_probe', 'INSERT'))$$,
  'GRANT 기본값: 새 테이블은 anon·authenticated·service_role에 자동 부여되지 않는다 (grant 명시 필요)'
);
select is_empty(
  $$select r.rolname from pg_roles r
    where r.rolname in ('anon','authenticated','service_role')
      and has_function_privilege(r.oid, 'public.__grant_probe_fn()', 'EXECUTE')$$,
  'GRANT 기본값: 새 함수는 anon·authenticated·service_role에 자동 실행 권한이 없다 (grant 명시 필요)'
);
select is_empty(
  $$select r.rolname from pg_roles r
    where r.rolname in ('anon','authenticated','service_role')
      and has_sequence_privilege(r.oid, 'public.__grant_probe_seq', 'USAGE,SELECT,UPDATE')$$,
  'GRANT 기본값: 새 시퀀스는 anon·authenticated·service_role에 자동 부여되지 않는다 (grant 명시 필요)'
);
drop sequence public.__grant_probe_seq;
drop function public.__grant_probe_fn();
drop table public.__grant_probe;

-- ── 실제 요청 경로: 로그인 직후 본인 프로필 조회는 되고, 권한 밖 작업은 42501
insert into auth.users (id, email) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.local');
insert into public.profiles (id, display_name, avatar_color)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '사용자A', '#208AEF');

set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}';

select is((select display_name from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'), '사용자A',
  'GRANT(AUTH-01) 로그인 직후 본인 profiles 조회 성공 (스테이징 회귀 자체는 위 profiles table_privs_are가 막는다)');
select throws_ok($$truncate public.items$$, '42501', null,
  'GRANT authenticated: TRUNCATE 불가 (RLS 우회 차단)');
select throws_ok($$delete from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, '42501', null,
  'GRANT(AUTH-04) authenticated: 본인 프로필이라도 직접 삭제 불가');

reset role;
set local role anon;
select throws_ok($$select 1 from public.profiles$$, '42501', null,
  'GRANT(PRD 8장) anon: profiles 조회 시 42501');

select * from finish();
rollback;
