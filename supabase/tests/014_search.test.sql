-- M6 검색 RPC search (PRD 7.11)
-- SEARCH-01 "내 아이템의 제목·카테고리명·메모·ocr_text, 내가 멤버인 공유 노트의 노트 제목·노트 메모·항목 제목·댓글. 대소문자 무시, 부분 일치. 1글자 이상"
-- SEARCH-02 "우선순위: 제목 > 카테고리 > 메모 > OCR", SEARCH-03 "필터: 카테고리, 알림 있음, 완료만. 알림·완료 필터를 켜면 공유 노트 결과는 제외"
-- ITEM-02 "pending 아이템은 검색 결과에서 제외", RULE-02·04 (서버 메타데이터·oEmbed 텍스트는 검색 대상 아님)
-- 정렬(2026-12-01 결정): 일치 우선순위 → 최근 생성순. 카테고리 필터를 켜도 노트 결과 제외(M6 결정)
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-0000000000e1', 'search-a@test.local'),
  ('bbbbbbbb-0000-0000-0000-0000000000e2', 'search-b@test.local');
insert into public.profiles (id, display_name, avatar_color) values
  ('aaaaaaaa-0000-0000-0000-0000000000e1', '사용자A', '#208AEF'),
  ('bbbbbbbb-0000-0000-0000-0000000000e2', '사용자B', '#E5484D');

select id as food from public.categories
  where user_id = 'aaaaaaaa-0000-0000-0000-0000000000e1' and name = '맛집' \gset

-- ── A의 아이템 (만든 시각을 달리해 최근순을 확인)
insert into public.items (id, user_id, url, platform, title, memo, ocr_text, category_id, is_done, og_title_suggestion, created_at) values
  ('e1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000e1', null, null, '성수 소금빵 카페', '빵지순례 코스', null, :'food', false, null, now() - interval '1 day'),
  ('e1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-0000000000e1', null, null, '제주 여행', '소금빵 맛집 메모', null, null, false, null, now() - interval '2 days'),
  ('e1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-0000000000e1', null, null, '영수증 스크린샷', null, '소금빵 2개 6,000원', null, false, null, now() - interval '3 days'),
  ('e1000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-0000000000e1', null, null, '할인 100% 이벤트', null, null, null, false, null, now() - interval '4 days'),
  ('e1000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'https://youtu.be/s', 'youtube', 'YouTube 브이로그', null, null, null, false, '소금빵 og 제목', now() - interval '5 days'),
  ('e1000000-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-0000000000e1', null, null, null, '소금빵 pending 메모', null, null, false, null, now() - interval '6 hours'),
  ('e1000000-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-0000000000e1', null, null, '흑임자 라떼', null, null, :'food', false, null, now() - interval '7 days'),
  ('e1000000-0000-0000-0000-000000000008', 'aaaaaaaa-0000-0000-0000-0000000000e1', null, null, '소금빵 예약', null, null, null, false, null, now() - interval '8 days');
update public.items set is_done = true, done_at = now() where id = 'e1000000-0000-0000-0000-000000000007';
insert into public.reminders (item_id, user_id, type, every_days, next_fire_at) values
  ('e1000000-0000-0000-0000-000000000008', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'repeat', 7, now() + interval '7 days');
-- B의 아이템
insert into public.items (id, user_id, title, created_at) values
  ('e2000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000e2', '소금빵 B의 것', now());

-- ── 공유 노트 (소유자 B). N1은 A가 멤버, N2는 A가 아님, N3는 A가 멤버지만 삭제됨
insert into public.notes (id, owner_id, title, memo, created_at, deleted_at) values
  ('e3000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000e2', '제주 3박 4일', '렌터카 소금빵 예약', now() - interval '1 day', null),
  ('e3000000-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-0000000000e2', '소금빵 비밀 노트', '', now(), null),
  ('e3000000-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-0000000000e2', '소금빵 지운 노트', '', now(), now());
insert into public.note_members (note_id, user_id, role) values
  ('e3000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'member'),
  ('e3000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'member');
insert into public.note_items (id, note_id, title, added_by, category_name, created_at) values
  ('e4000000-0000-0000-0000-000000000001', 'e3000000-0000-0000-0000-000000000001', '흑돼지 맛집', 'bbbbbbbb-0000-0000-0000-0000000000e2', '맛집', now() - interval '2 days'),
  ('e4000000-0000-0000-0000-000000000002', 'e3000000-0000-0000-0000-000000000001', '소금빵 투어', 'bbbbbbbb-0000-0000-0000-0000000000e2', null, now() - interval '3 days'),
  ('e4000000-0000-0000-0000-000000000003', 'e3000000-0000-0000-0000-000000000002', '소금빵 비밀 항목', 'bbbbbbbb-0000-0000-0000-0000000000e2', null, now());
insert into public.note_comments (note_item_id, user_id, body) values
  ('e4000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-0000000000e2', '소금빵도 사자');

set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-0000000000e1","role":"authenticated"}';

-- ── SEARCH-01·02 대상·일치 필드·정렬
select results_eq(
  $$select kind, title, matched_field, note_title from public.search('소금빵')$$,
  $$values
    ('item'::text, '성수 소금빵 카페'::text, 'title'::text, null::text),
    ('item', '소금빵 예약', 'title', null),
    ('item', '제주 여행', 'memo', null),
    ('item', '영수증 스크린샷', 'ocr', null),
    ('note_item', '소금빵 투어', 'note_item_title', '제주 3박 4일'),
    ('note', '제주 3박 4일', 'note_memo', '제주 3박 4일'),
    ('note_item', '흑돼지 맛집', 'note_comment', '제주 3박 4일')$$,
  'SEARCH-01·02: 제목·메모·OCR·노트 메모·항목 제목·댓글에서 찾고, 우선순위(제목>메모>OCR>노트) → 최근순'
);
select is_empty($$select 1 from public.search('소금빵') where id = 'e1000000-0000-0000-0000-000000000006'$$,
  'ITEM-02: 제목 없는(pending) 아이템은 메모가 맞아도 제외');
select is_empty($$select 1 from public.search('소금빵') where id = 'e2000000-0000-0000-0000-000000000001'$$,
  'SEARCH-01·RLS: 다른 사용자의 아이템은 나오지 않는다');
select is_empty($$select 1 from public.search('소금빵') where note_id in ('e3000000-0000-0000-0000-000000000002', 'e3000000-0000-0000-0000-000000000003')$$,
  'SEARCH-01: 멤버가 아닌 노트·삭제된 노트는 나오지 않는다');
select is_empty($$select 1 from public.search('og 제목')$$,
  'RULE-02·04: 서버 메타데이터(og_title_suggestion)는 검색 대상이 아니다');

select results_eq(
  $$select title, matched_field from public.search('맛집') where kind = 'item'$$,
  $$values ('성수 소금빵 카페'::text, 'category'::text), ('흑임자 라떼', 'category'), ('제주 여행', 'memo')$$,
  'SEARCH-02: 카테고리명 일치는 메모보다 앞 (카테고리 > 메모), 같은 단계는 최근순'
);
select is((select matched_field from public.search('맛집') where kind = 'note_item'), 'note_item_title',
  'SEARCH-01: 노트 항목 제목에서 일치');
select is((select matched_field from public.search('제주') where kind = 'note'), 'note_title',
  'SEARCH-01: 노트 제목에서 일치');
select is((select matched_field from public.search('제주') where kind = 'item'), 'title',
  'SEARCH-02: 제목이 맞으면 다른 필드보다 제목');

-- ── 대소문자·1글자·특수문자·빈 검색어
select is((select title from public.search('youtube')), 'YouTube 브이로그', 'SEARCH-01: 대소문자 무시');
select results_eq($$select title, matched_field from public.search('빵') where kind = 'item'$$,
  $$values ('성수 소금빵 카페'::text, 'title'::text), ('소금빵 예약', 'title'), ('제주 여행', 'memo'), ('영수증 스크린샷', 'ocr')$$,
  'SEARCH-01 경계: 한국어 1글자 검색');
select results_eq($$select title from public.search('%')$$, $$values ('할인 100% 이벤트'::text)$$,
  'SEARCH-01: %는 와일드카드가 아니라 글자로 찾는다');
select is_empty($$select 1 from public.search('_')$$, 'SEARCH-01: _도 글자로 찾는다 (일치 없음)');
select is_empty($$select 1 from public.search('')$$, 'SEARCH-01 경계: 빈 검색어는 결과 없음');
select is_empty($$select 1 from public.search('   ')$$, 'SEARCH-01 경계: 공백만 있는 검색어는 결과 없음');
select is((select count(*) from public.search('  소금빵  ')), 7::bigint, 'SEARCH-01: 앞뒤 공백은 무시');

-- ── SEARCH-03 필터 (켜면 노트 결과 제외)
select results_eq(format($$select title from public.search('소금빵', category_id => %L::uuid)$$, :'food'), $$values ('성수 소금빵 카페'::text)$$,
  'SEARCH-03: 카테고리 필터 — 그 카테고리 아이템만, 노트 결과 제외');
select results_eq($$select title from public.search('소금빵', has_reminder => true)$$, $$values ('소금빵 예약'::text)$$,
  'SEARCH-03: 알림 있음 — 알림이 켜진 아이템만, 노트 결과 제외');
select results_eq($$select title from public.search('라떼', done_only => true)$$, $$values ('흑임자 라떼'::text)$$,
  'SEARCH-03: 완료만');
select is_empty($$select 1 from public.search('소금빵', done_only => true)$$,
  'SEARCH-03: 완료만 — 완료 아닌 아이템과 노트 결과는 나오지 않는다');

-- ── 페이지 나누기
select results_eq($$select title from public.search('소금빵', "limit" => 2)$$,
  $$values ('성수 소금빵 카페'::text), ('소금빵 예약')$$, 'SEARCH-01 페이지: limit');
select results_eq($$select title from public.search('소금빵', "limit" => 2, "offset" => 2)$$,
  $$values ('제주 여행'::text), ('영수증 스크린샷')$$, 'SEARCH-01 페이지: offset은 같은 정렬의 다음 몫');

-- ── 다른 사용자(B): 자기 아이템 + 자기 노트, A의 아이템은 없다
set local request.jwt.claims to '{"sub":"bbbbbbbb-0000-0000-0000-0000000000e2","role":"authenticated"}';
select results_eq(
  $$select kind, title from public.search('소금빵') where kind = 'item'$$,
  $$values ('item'::text, '소금빵 B의 것'::text)$$,
  'SEARCH-01·RLS: B에게는 B의 아이템만'
);

-- ── 권한
reset role;
select ok(not has_function_privilege('anon', 'public.search(text, uuid, boolean, boolean, int, int)', 'execute'),
  'GRANT: anon은 검색 RPC를 실행할 수 없다');

-- ── 리뷰 보강: 같은 아이템 안의 우선순위, 알림 상태, 삭제, 동률 쪽 나누기, 인자 경계, invoker
insert into public.categories (user_id, name) values ('aaaaaaaa-0000-0000-0000-0000000000e1', '우선카테');
select id as prio from public.categories where user_id = 'aaaaaaaa-0000-0000-0000-0000000000e1' and name = '우선카테' \gset
insert into public.items (id, user_id, title, memo, ocr_text, category_id, created_at, deleted_at) values
  ('e5000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000e1', '테스트 하나', '우선카테 메모', '우선카테 글자', :'prio', now(), null),
  ('e5000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-0000000000e1', '테스트 둘', '메모오씨알 메모', '메모오씨알 글자', null, now(), null),
  ('e5000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-0000000000e1', '알림꺼짐 항목', null, null, null, now(), null),
  ('e5000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-0000000000e1', '알림울림 항목', null, null, null, now(), null),
  ('e5000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-0000000000e1', '지운항목', null, null, null, now(), now());
insert into public.reminders (item_id, user_id, type, every_days, next_fire_at, enabled) values
  ('e5000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'repeat', 7, now() + interval '7 days', false);
insert into public.reminders (item_id, user_id, type, target_date, lead_days, next_fire_at, fired) values
  ('e5000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'date', current_date - 1, 0, now() - interval '1 day', true);
insert into public.note_items (id, note_id, title, added_by, created_at) values
  ('e4000000-0000-0000-0000-000000000009', 'e3000000-0000-0000-0000-000000000001', '항목댓글둘다', 'bbbbbbbb-0000-0000-0000-0000000000e2', now());
insert into public.note_comments (note_item_id, user_id, body) values
  ('e4000000-0000-0000-0000-000000000009', 'bbbbbbbb-0000-0000-0000-0000000000e2', '항목댓글둘다 댓글');
-- 만든 시각이 모두 같은 55개 (같은 시각이면 id로 순서를 정해야 쪽 사이 중복·누락이 없다)
insert into public.items (user_id, title, created_at)
  select 'aaaaaaaa-0000-0000-0000-0000000000e1', '동률 ' || g, timestamptz '2026-11-01 00:00:00+00' from generate_series(1, 55) g;

set local role authenticated;
set local request.jwt.claims to '{"sub":"aaaaaaaa-0000-0000-0000-0000000000e1","role":"authenticated"}';

select is((select matched_field from public.search('우선카테')), 'category',
  'SEARCH-02: 한 아이템의 카테고리·메모·OCR이 모두 맞으면 카테고리');
select is((select matched_field from public.search('메모오씨알')), 'memo',
  'SEARCH-02: 한 아이템의 메모·OCR이 모두 맞으면 메모');
select is((select matched_field from public.search('항목댓글둘다')), 'note_item_title',
  'SEARCH-02: 노트 항목 제목·댓글이 모두 맞으면 항목 제목');
select is_empty($$select 1 from public.search('알림', has_reminder => true)$$,
  'SEARCH-03: 꺼진 알림·이미 울린 알림은 "알림 있음"이 아니다');
select is_empty($$select 1 from public.search('지운항목')$$, 'SEARCH-01: 삭제 표시된 아이템은 제외');

select is(
  (select count(distinct id) from (
     select id from public.search('동률', "limit" => 30, "offset" => 0)
     union all select id from public.search('동률', "limit" => 30, "offset" => 30)) x),
  55::bigint, 'SEARCH-01 페이지: 만든 시각이 같아도 쪽 사이 중복·누락 없음 (30 + 25 = 55)');
select is((select count(*) from public.search('동률', "limit" => 51)), 50::bigint, 'SEARCH-01 페이지 경계: limit은 최대 50');
select is((select count(*) from public.search('동률', "limit" => 0)), 1::bigint, 'SEARCH-01 페이지 경계: limit 0은 1로');
select results_eq($$select id from public.search('동률', "limit" => 5, "offset" => -1)$$,
  $$select id from public.search('동률', "limit" => 5, "offset" => 0)$$, 'SEARCH-01 페이지 경계: 음수 offset은 0으로');

reset role;
select is((select prosecdef from pg_proc where oid = 'public.search(text, uuid, boolean, boolean, int, int)'::regprocedure), false,
  'RLS: 검색 RPC는 security invoker (호출자 RLS 적용)');

select * from finish();
rollback;
