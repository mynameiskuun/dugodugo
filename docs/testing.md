# 테스트 원칙

> 목표: **코드가 틀렸을 때 실패하는 테스트.** 통과시키기 위한 테스트는 쓰지 않는다.
> 커버리지 수치보다 **P0 요구사항 ID별 수용 기준(AC)이 테스트로 검증되는지**를 우선한다.

---

## 1. 핵심 규칙

| # | 규칙 |
| --- | --- |
| T-1 | **기대값은 명세(PRD의 AC·표)에서 가져온다.** 구현 코드를 보고 기대값을 만들지 않는다 |
| T-2 | **테스트 이름에 요구사항 ID**를 넣는다. 예: `it('NORM-02: instagram reel의 query를 모두 제거한다')` |
| T-3 | **경계값·실패 경로를 반드시 포함**한다. 정상 경로만 있는 테스트는 미완성 |
| T-4 | **부정 테스트**(되면 안 되는 것)를 쓴다. 특히 권한·RULE 위반 |
| T-5 | **결과 상태를 검증**한다. 호출 여부(`toHaveBeenCalled`)만 확인하지 않는다 |
| T-6 | **모킹은 시스템 바깥 경계에서만** 한다 (아래 표). DB·RLS는 모킹 금지 |
| T-7 | 새 테스트는 **한 번 실패하는 것을 확인**한 뒤 통과시킨다 (구현 전 작성, 또는 구현을 잠시 깨서 확인) |
| T-8 | 실패하는 테스트를 **skip·삭제·기대값 수정으로 통과시키지 않는다.** 명세가 바뀐 경우에만 기대값을 바꾸고 커밋 메시지에 근거 ID를 적는다 |

---

## 2. 모킹 기준

| 대상 | 방식 |
| --- | --- |
| 시간 | `jest.useFakeTimers()` / `jest.setSystemTime()` 또는 시각 주입. 시간대는 명시 (`Asia/Seoul` 기본 + 다른 시간대 1개) |
| 외부 웹사이트(og 조회 대상) | 실제 응답을 저장한 fixture HTML (`__fixtures__/`) |
| 웹 푸시·이메일 발송 | 발송 함수만 대체하고 **무엇을 몇 번 보냈는지** 기록해서 검증 |
| 브라우저 API(IndexedDB, Clipboard, Badging) | `fake-indexeddb` 등 실제 동작하는 대체 구현 우선, 없으면 최소 대체 |
| **Supabase DB·RLS·RPC** | **모킹 금지.** 로컬 스택(`pnpm db:start`)에서 pgTAP 또는 실제 클라이언트로 검증 |
| 자기 코드의 다른 모듈 | 모킹하지 않는다 (필요하면 설계를 바꿔 순수 함수로 분리) |

---

## 3. 그냥 통과하는 테스트 — 금지 패턴

| 패턴 | 나쁜 예 | 고친 예 |
| --- | --- | --- |
| 구현 복사 기대값 | `expect(normalize(u)).toBe(u.split('?')[0])` | `expect(normalize('https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2')).toBe('https://www.instagram.com/reel/C9xR2mKp7Ab/')` |
| 가짜를 검증 | `insert`를 모킹해 성공 반환 → "성공" 확인 | 로컬 DB에 저장 후 행을 조회해 값 확인 |
| 호출 여부만 | `expect(api.save).toHaveBeenCalled()` | `expect(api.save).toHaveBeenCalledWith(expect.objectContaining({ title: '제주 카페', status: 'ready' }))` 또는 결과 상태 조회 |
| 약한 단언 | `toBeTruthy()`, `toBeDefined()` | 정확한 값·형태 비교 |
| 스냅샷 남용 | 화면 전체 스냅샷 + 일괄 `-u` | 사용자에게 보이는 문구·상태를 직접 단언 |
| 정상 경로만 | 제목 있는 저장만 | 0자·공백만·1자·60자·61자 |
| 시간 회피 | "미래면 OK" | 고정 시각 기준 정확한 `next_fire_at` 비교 |

---

## 4. 영역별 필수 케이스

| 영역 | 반드시 포함 |
| --- | --- |
| NORM | PRD 7.3 정규화 표의 **모든 행** + 공통 제거 파라미터 각각 + URL 없음·여러 개·잘못된 URL |
| ITEM | 제목 경계값(0/공백/1/60/61), pending 전환, 검색 제외 |
| SHARE-07 오프라인 | 같은 UUID 재시도 → DB 행 1개, 업로드 중 연결 끊김 → 재개 후 중복 없음 |
| SHOT | 10장 허용·11장 거부, 삭제 후 `ocr_text` 재계산, OCR 실패해도 저장 성공 |
| CLIP-03 병합 | 4분 59초·5분 0초·5분 1초, [아니요] 후 같은 쌍 재제안 없음 |
| SEARCH | 일치 필드 우선순위(제목>카테고리>메모>OCR), 필터 시 노트 결과 제외, 1글자 |
| NOTE·RLS | **권한표 모든 행 × (소유자·멤버·비멤버·비로그인)**. 허용과 거부 둘 다 |
| GRANT | 새 테이블·함수는 `supabase/tests/008_table_grants.test.sql`에 역할별 권한(`table_privs_are`)을 추가. 로컬도 자동 권한이 없으므로 grant를 빠뜨리면 RLS 테스트부터 42501로 실패한다 |
| NOTE 한도 | 멤버 20명째 성공·21명째 실패, 항목 300·301 |
| REM | 날짜 기준 4가지 시점, 반복 3가지 주기, 1/31 + 매달, 시간대 경계, 과거 시각 거부, `dispatch_reminders` 2회 연속 실행 시 1회만 발송 |
| RULE | 폐쇄형 URL로 Edge Function 호출 시 외부 요청 0건, 기기 미리보기 이미지가 서버로 전송되는 경로 없음 |

---

## 5. 테스트 데이터

- 실제 앱이 넘겨주는 형태를 fixture로 모은다: Instagram·TikTok·YouTube·X 공유 텍스트(문구 + 해시태그 + 단축 URL), og 응답 HTML.
- 위치: 단위 테스트 옆 `__fixtures__/`, DB 시드는 `supabase/tests/fixtures/`.
- 개인정보·실제 계정 ID를 넣지 않는다.

---

## 6. 위치·명령

| 종류 | 위치 | 명령 |
| --- | --- | --- |
| 단위·컴포넌트 (Jest) | `apps/app/src/**/__tests__/*.test.ts(x)` | `pnpm test` |
| DB·RLS (pgTAP) | `supabase/tests/*.test.sql` | `pnpm db:test` (Docker 필요) |
| 통합 (Jest + 실제 로컬 Supabase API·RLS) | `apps/app/src/**/__integration__/*.int.test.ts` | `pnpm test:integration` (`pnpm db:start` 필요, `pnpm test`·Stop 훅·CI에는 미포함) |
| 성능 (Jest + 실제 로컬 Supabase, 대량 데이터) | `apps/app/src/**/__perf__/*.perf.test.ts` | `pnpm test:perf` (`pnpm db:start` 필요, 한 번에 하나씩). 통합 테스트와 동시에 돌리면 서로 부하를 줘 시간 초과·측정값 왜곡이 생겨 분리했다 |
| E2E (Playwright 검토) | `e2e/` | 추후 추가 |

---

## 7. 자동 점검

- **Stop 훅**(`.claude/hooks/stop-checks.mjs`): `apps/`·`supabase/` 변경이 있으면 Claude 작업 종료 전에 `lint → typecheck → test` 실행, 실패 시 종료 차단. pgTAP은 Docker가 필요해 포함하지 않음 → DB 변경 시 `pnpm db:test` 별도 실행.
- **test-reviewer 에이전트**(`.claude/agents/test-reviewer.md`): 기능 단위 완료 시 AC 대조로 테스트 품질 리뷰. 읽기 전용.
- 리뷰 질문: **"이 테스트가 잡아내는 버그는 무엇인가?"** 답이 없으면 지운다.
