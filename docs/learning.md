# 학습 노트 — Spring Boot 개발자를 위한 모아 기술 가이드

> 이 프로젝트의 프런트·BaaS 기술을 **Spring Boot 백엔드 개념에 대응**시켜 설명한다. 코드를 읽을 때 옆에 두고 보는 용도.
> 작업 건마다 갱신한다(CLAUDE.md "학습 노트 규칙"). 마지막 장 **"추후 학습 필요"** 에 앞으로 익힐 것을 쌓는다.

## 0. 한눈에 보는 대응표

| 이 프로젝트 | Spring 쪽에서 비슷한 것 | 다른 점 |
| --- | --- | --- |
| Supabase (Postgres + PostgREST + Auth + Storage) | Spring Boot 서버 + Spring Data REST + Spring Security + S3 | **서버 코드가 거의 없다.** 클라이언트가 DB 테이블에 REST로 직접 접근하고, 권한은 DB의 RLS가 막는다 |
| RLS 정책 (`create policy`) | `@PreAuthorize`, 서비스 계층 권한 체크 | 권한 검사가 **DB 행 단위**로 붙는다. 앱 코드를 우회해도(직접 REST 호출) 못 뚫는다 |
| `grant` | DB 계정 권한 | RLS 이전 단계. grant가 없으면 RLS를 보기도 전에 `42501 permission denied` |
| `auth.uid()` | `SecurityContextHolder.getContext().getAuthentication()` | 요청 JWT의 `sub`를 SQL에서 꺼내 쓴다 |
| RPC (`create function`) | `@Service` 메서드 + `@Transactional` | Postgres 함수. 여러 테이블을 한 트랜잭션으로 바꿀 때 |
| Edge Function (Deno) | 별도 `@RestController` | 외부 API 호출 등 DB만으론 안 되는 일. M4(og 메타데이터)부터 |
| `supabase/migrations/*.sql` | Flyway `V1__*.sql` | 파일명 타임스탬프 순 적용. CI가 dev push 때 스테이징에 `supabase db push` |
| pgTAP (`supabase/tests`) | JUnit + `@DataJpaTest` | SQL로 쓰는 테스트. `pnpm db:test` |
| 로컬 Supabase (Docker) | Testcontainers / docker-compose | `pnpm db:start` |
| Expo Router 파일 (`src/app/**`) | `@RequestMapping` | **파일 경로 = URL.** `items/[id]/input.tsx` → `/items/:id/input` |
| `Stack.Protected guard` | Security filter chain | 화면 접근 제어(UX일 뿐, 진짜 권한은 RLS) |
| React 컴포넌트 | Thymeleaf 템플릿 + 컨트롤러 로직 | 상태가 바뀌면 함수가 다시 실행돼 화면을 다시 그린다 |
| Zustand store | 싱글턴 `@Component` (메모리 상태) | 구독한 컴포넌트만 다시 그린다 |
| React Query | `@Cacheable` + 재조회 | 서버 데이터 캐시. 키 단위 무효화(`invalidateQueries`) |
| `*.web.ts` / `*.ts` 분기 | `@Profile`, `@ConditionalOnProperty` | 번들러가 플랫폼별 파일을 골라 넣는다 |
| pnpm workspace | Gradle 멀티모듈 | `apps/app` 하나 + 루트 스크립트 |
| Jest | JUnit 5 | `describe`=클래스, `it`=`@Test`, `expect`=AssertJ |
| Vercel | 정적 파일 서버(nginx) + 배포 파이프라인 | 우리는 SSG 결과(`dist/`)만 올린다. 서버 런타임 없음 |

---

## 1. TypeScript — Java와 다르게 읽어야 할 것

| 문법 | 뜻 | Java로 치면 |
| --- | --- | --- |
| `type A = { x: string }` | 객체 모양 정의 | DTO/record. **구조적 타이핑** — 이름이 달라도 모양이 같으면 같은 타입 |
| `x?: string` | 있어도 없어도 됨(`undefined`) | `Optional`에 가까움 |
| `string \| null` | 유니언 | 값이 둘 중 하나 |
| `{ kind: 'link'; … } \| { kind: 'text'; … }` | **판별 유니언** | `sealed interface` + record들, `switch`로 분기. `kind`를 검사하면 그 분기 안에서 타입이 좁혀진다 |
| `Pick<Item, 'id' \| 'url'>`, `Omit<…>` | 기존 타입에서 필드 골라내기 | 프로젝션 DTO |
| `as const` | 리터럴 그대로 고정 | `'/items/[id]'`가 `string`이 아닌 그 문자열 타입이 됨 (라우트 타입 검사용) |
| `x!` | "null 아님" 단언 | 검사 없이 강제 — 남용 금지 |
| `async/await`, `Promise<T>` | 비동기 | `CompletableFuture<T>` |
| `export` / `import` | 모듈 공개 | `public` + `import` |

- 타입은 **컴파일 시에만** 존재하고 실행 시 사라진다(제네릭 소거보다 더 철저). 그래서 서버 응답 검증은 런타임 코드로 따로 해야 한다.
- DB 타입은 자동 생성: `pnpm db:types` → `apps/app/src/lib/supabase/database.types.ts` (JPA 엔티티를 스키마에서 생성하는 느낌).

## 2. React — 화면이 그려지는 방식

- **컴포넌트 = 함수.** props(입력)와 state(내부 상태)로 JSX(화면)를 돌려준다. state가 바뀌면 **함수 전체가 다시 실행**된다(재렌더). 서블릿처럼 요청당 한 번이 아니다.
- **훅(hook)** — 함수 컴포넌트에 기능을 붙이는 함수. 항상 같은 순서로 호출해야 한다(조건문 안 금지).

| 훅 | 용도 | 이 프로젝트 예 |
| --- | --- | --- |
| `useState` | 화면 상태 | `share.tsx`의 중복 시트 상태 |
| `useEffect` | 렌더 **후** 부수효과(네트워크, 이동, 저장) | `share.tsx` 공유 처리, `(tabs)/index.tsx` 게이트 판정 |
| `useMemo` | 계산 결과 캐시(의존값이 바뀔 때만 재계산) | `share.tsx`의 `planShare` 결정 고정 |
| `useRef` | 재렌더해도 유지되는 변수, 바뀌어도 재렌더 안 함 | `share.tsx`의 `handled`(한 번만 처리) |
| `useSyncExternalStore` | 외부 값 구독, SSG 때 값 지정 | `item-form.tsx` 붙여넣기 버튼(하이드레이션 불일치 방지) |

- **린트 규칙 `react-hooks/set-state-in-effect`**: effect 안에서 곧바로 `setState`하면 렌더가 연쇄된다 → "렌더 중에 계산"(`useMemo`)으로 바꾼다. M3 `share.tsx`가 그렇게 바뀐 이유.
- **React Compiler**(`app.json` `reactCompiler: true`)가 메모이제이션을 자동으로 해 준다. 그래서 규칙 위반을 린트가 엄격히 잡는다.
- **개발 모드에서 effect가 두 번 돈다**(StrictMode). 부수효과는 두 번 실행돼도 안전하게 짜거나 `useRef`로 막는다.

## 3. Expo Router — URL과 화면

- `apps/app/src/app/` 아래 파일이 라우트. `_layout.tsx`는 하위 라우트를 감싸는 공통 틀(필터·레이아웃).
- `useLocalSearchParams()` = `@RequestParam`/`@PathVariable`. 값이 배열일 수 있다(같은 키 여러 번).
- 이동: `router.push`(기록 쌓기) / `router.replace`(현재 기록 바꾸기) / `router.back`. **공유 흐름은 `replace`** — 기록을 안 남겨 Android 뒤로가기가 원래 SNS 앱으로 돌아간다.
- `Stack.Protected guard={조건}`: 조건이 거짓이면 그 화면들이 사라지고 다른 화면으로 보낸다. `/share`는 로그아웃 상태에서도 열려야 해서 가드 밖에 둔다(`_layout.tsx`).
- **타입 라우트**: `.expo/types/router.d.ts`가 존재하는 라우트 목록으로 `router.push` 인자를 검사한다. 새 화면을 만들면 **`pnpm dev`를 한 번 실행해야** 이 파일이 갱신된다(안 하면 typecheck 실패).
- **웹 빌드는 SSG**(`output: static`): 빌드 때 각 화면을 HTML로 미리 만든다. 브라우저 API(`window`, `navigator`)는 빌드 때 없으므로 effect 안이나 `useSyncExternalStore`의 서버 값으로 처리한다. 동적 경로(`/items/:id`)는 `vercel.json` rewrite로 `items/[id].html`에 연결한다.

## 4. 상태 관리 — 서버 데이터 vs 화면 상태

- **React Query**(`items-api.ts`): `useQuery({ queryKey, queryFn })`로 서버 데이터를 캐시. `isFetched`(한 번이라도 조회 끝남)를 게이트·배지 판정 시점으로 쓴다.
- **Zustand**(`create(() => 초기값)`): 메모리 싱글턴 상태. `useStore(selector)`로 구독, `getState()/setState()`로 컴포넌트 밖에서 읽고 쓴다. 예: 오프라인 대기열(`lib/offline-queue/sync.ts`), 게이트 세션(`features/items/input-gate.ts`).
  - 게이트 상태는 일부러 **영속화하지 않는다** → 웹에서 페이지를 새로 열면(=콜드 스타트) 초기화(ITEM-03).
- **오프라인 대기열**(SHARE-07): 쓰기는 먼저 IndexedDB 대기열에 넣고 화면엔 즉시 반영, 연결되면 업로드. 아웃박스 패턴(트랜잭셔널 아웃박스)과 같은 생각. 생성은 클라이언트 UUID + `on conflict do nothing`으로 멱등.

## 5. Supabase — "서버 없는 백엔드"를 읽는 법

1. 클라이언트가 `supabase.from('items').select(...).eq('url', x)` 호출 → PostgREST가 `GET /rest/v1/items?url=eq.x` → SQL로 변환.
2. 요청 JWT로 역할이 `authenticated`가 되고 `auth.uid()`가 정해진다.
3. **grant 확인** (없으면 42501) → **RLS 정책** 확인(`using`=읽기 조건, `with check`=쓰기 조건) → 결과.
4. 남의 행은 에러가 아니라 **조용히 0행**이 된다(조회·수정·삭제). "403이 아니라 빈 결과"에 익숙해질 것.

- 트리거로 서버 규칙을 강제: 예) 제목 유무로 `status`를 `pending/ready`로 갱신(`items_normalize_title`, `supabase/migrations/20261130000000_m1_schema_rls.sql`).
- 키 종류: `publishable`(=anon, 브라우저에 노출돼도 됨, RLS가 막음) / `secret`(=service_role, **RLS 무시**, 서버·테스트 전용, 절대 앱에 넣지 않음).
- 권한 기본값 함정: 새 Supabase 프로젝트는 테이블 자동 grant가 없다 → 새 테이블·함수는 **같은 마이그레이션에서 grant 명시** + `supabase/tests/008_table_grants.test.sql` 갱신(`20261201100000_explicit_table_grants.sql` 머리말 참고).

## 6. PWA·브라우저 API

| 기능 | 무엇 | 이 프로젝트 |
| --- | --- | --- |
| Web App Manifest | 설치형 웹앱 메타데이터(이름, 아이콘, 시작 URL) | `apps/app/public/manifest.webmanifest` |
| Service Worker | 브라우저 안의 프록시. 같은 출처 요청을 가로채 캐시 응답 가능(서블릿 필터와 비슷하지만 **클라이언트 쪽**) | `public/sw.js` — 앱 셸 캐시, 동적 경로 매핑 |
| Web Share Target | 설치된 PWA를 OS 공유 시트에 등록. 공유하면 `GET /share?title&text&url`로 앱을 연다 | `manifest.share_target`, `src/app/share.tsx` (Android Chrome만, iOS Safari 미지원) |
| Badging API | 앱 아이콘 숫자 배지 | `src/lib/app-badge.web.ts` (설치된 PWA·지원 브라우저만) |
| Clipboard API | `navigator.clipboard.readText()` — 사용자 동작 안에서만, 브라우저가 확인을 띄울 수 있음 | `src/lib/clipboard.web.ts` |
| CORS | 브라우저는 다른 출처 응답을 JS가 못 읽게 막는다 | 그래서 웹에선 단축 링크 해제·기기 미리보기가 안 된다(web-mvp 1장) |

## 7. Vercel 배포

- `vercel.json`: 빌드 명령, 산출물 폴더(`apps/app/dist`), `rewrites`(nginx `try_files`와 비슷), 보안 헤더, `ignoreCommand`(dev 브랜치만 빌드).
- 새 동적 화면을 추가하면 **rewrite와 `sw.js` 매핑 둘 다** 추가해야 새로고침·오프라인에서 열린다(M3 `/items/:id/input`).
- 환경변수는 Preview(dev 브랜치) 전용. `EXPO_PUBLIC_*`는 **빌드 때 번들에 박히는 공개 값**(Spring `application.yml`처럼 런타임 주입이 아님).

## 8. 테스트 도구

- Jest: `describe/it/expect`. 비동기는 `await expect(p).resolves.toBe(...)`.
- `@testing-library/react-native`: 컴포넌트를 렌더하고 사람이 보는 방식(역할·라벨·문구)으로 찾아 누른다. v14는 `render`·`fireEvent`가 async.
- `jest.mock('모듈', () => …)`: 모듈 바꿔치기(Mockito). 팩토리 안에서 바깥 변수를 쓰려면 이름이 `mock`으로 시작해야 한다(호이스팅 때문).
- `jest.isolateModules`: 모듈을 새로 불러와 "앱을 새로 연 상태"를 흉내.
- 원칙(`docs/testing.md`): DB·RLS는 모킹하지 않는다 → 통합 테스트(`__integration__`, `pnpm test:integration`)는 로컬 Supabase에 실제 요청.
- **화면 로직은 순수 함수로 빼서 테스트**한다. 컴포넌트는 결정대로 실행만 하게 둔다(컨트롤러를 얇게, 서비스를 테스트하는 것과 같은 전략).

---

## 9. 기능별 플로우

### M3 공유 수신 (SHARE-02/06/09, AUTH-03 웹 대응)

```
Android SNS 앱 → 공유 시트 "모아"(설치된 PWA)
  → 브라우저가 GET /share?title&text&url 로 앱 실행                      manifest.webmanifest
  → share.tsx: planShare(로그인 상태, 파라미터, 보관본, 대기열 준비)       features/share/share-flow.ts
      ├ 로그인 전  → 공유를 localStorage에 보관 + "앱에서 로그인해 주세요"  features/share/pending-share.ts
      │              로그인 후 보관함(index.tsx) → planHomeEntry → /share 로 이어서
      ├ 내용 없음  → "공유 받은 내용이 없어요"
      └ 저장       → parseShare: URL 추출·정규화, 나머지 문구 = 메모        features/share/share-intake.ts
                    → (링크면) findExistingItem: 서버 조회 + 기기 목록      features/share/duplicate.ts
                         같은 URL 있음 → 시트 [그래도 저장] [기존 항목 열기]
                    → createItem(제목 없음 = pending) → 대기열 → 서버       items-api.ts, lib/offline-queue
                    → router.replace(/items/{id}/input?via=share)         app/items/[id]/input.tsx
```

### M3 S-INPUT · 게이트 · 배지 (ITEM-02/03/05)

```
보관함 첫 표시(index.tsx)
  → 서버 목록 조회 끝 + 대기열 복원 끝 → planHomeEntry
      → pending 있으면 /items/{첫 id}/input?via=gate  ("1/3")           features/items/input-gate.ts
S-INPUT [완료]   → updateItem(대기열) → inputExit: 게이트면 다음 pending, 아니면 뒤로/보관함
S-INPUT [나중에] → inputExit: 게이트면 이번 세션 해제(메모리), 다음 콜드 스타트에 다시
"정보 입력 필요" 카드 → itemHref → input?via=card                       features/items/item-href.ts
배지: _layout.tsx → badgeValue(로그인 상태, 조회 여부, pending 수) → navigator.setAppBadge
```

---

## 10. 추후 학습 필요

개발·운영에 필요한 순서대로. 익힌 항목은 지우지 말고 `[x]`로 표시.

**기초 (지금 코드 읽기에 바로 필요)**
- [ ] TypeScript 판별 유니언·제네릭·유틸리티 타입(`Pick`, `Omit`, `Partial`, `Extract`) — TS Handbook "Narrowing", "Utility Types"
- [ ] React 훅 규칙과 렌더 주기(`useEffect` 의존 배열, StrictMode 이중 실행) — react.dev "You Might Not Need an Effect"
- [ ] Expo Router 레이아웃·스택·`Protected`·타입 라우트 — docs.expo.dev/router (SDK 58 버전 문서로)
- [ ] Postgres RLS(`using` vs `with check`), `security definer` 함수의 위험 — Supabase "Row Level Security"

**M4~M7에서 필요**
- [ ] Supabase Edge Functions(Deno 런타임, 배포·시크릿) — M4 `fetch_open_metadata`
- [ ] Supabase Storage(비공개 버킷, 서명 URL, 정책) — M5 스크린샷
- [ ] Web Worker + Tesseract.js(브라우저 OCR) — M5
- [ ] `pg_trgm` 인덱스·`ILIKE` 성능, `EXPLAIN ANALYZE` — M6 검색
- [ ] Supabase Realtime(Postgres 변경 구독) — M7 공유 노트

**운영**
- [ ] Service Worker 생명주기(install/activate/업데이트, 캐시 무효화) — 배포 후 "옛 화면" 문제 대응
- [ ] Web Push(VAPID)·iOS PWA 푸시 제약 — M8
- [ ] Vercel Preview/Production 환경변수·도메인·Deployment Protection
- [ ] Supabase 마이그레이션 운영(`db push`, 롤백 전략, 스테이징→운영), 백업
- [ ] Sentry·PostHog 연동과 개인정보(RULE 준수 범위) — M9
- [ ] Playwright E2E(오프라인·서비스 워커 포함) — M2·M3 테스트 공백
