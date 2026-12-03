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
- **Edge Function** (`supabase/functions/<이름>/index.ts`, M4 `fetch_open_metadata`): Deno 런타임에서 도는 서버 코드 한 개 = `@RestController` 메서드 하나. `Deno.serve(req => Response)`가 진입점이고, 앱은 `supabase.functions.invoke('이름', { body })`로 `POST /functions/v1/<이름>`을 부른다(브라우저라 CORS `OPTIONS` 응답 필요).
  - 인증: `verify_jwt`(config.toml)는 게이트웨이의 JWT 서명 검사다. **새 publishable key도 anon 역할로 통과**하므로 "로그인 사용자만"은 함수 안에서 `/auth/v1/user`로 다시 확인한다(Spring의 필터가 익명 토큰을 통과시킨 뒤 `@PreAuthorize("isAuthenticated()")`로 막는 것과 같음). 코드: `supabase/functions/fetch_open_metadata/index.ts`의 `isSignedInUser`.
  - 테스트: Deno가 없어도 되게 핵심 로직은 웹 표준 API만 쓰는 `supabase/functions/_shared/open-metadata.ts`로 빼고, 네트워크(`fetch`)는 **인자로 주입**한다(생성자 주입 + Mockito와 같은 발상). 앱 Jest가 이 파일을 직접 import해 가짜 fetch로 "어느 주소에 요청했는지"를 단언한다.
  - `guardedFetch`: 주입하는 fetch를 한 번 감싸 "나가는 요청마다 로그 + 금지 주소면 차단"을 붙인다. Spring의 `ClientHttpRequestInterceptor`(RestTemplate 인터셉터)와 같은 자리. 앱 쪽 채우기 루프도 같은 방식으로 `runBackfill(targets, deps)`에 요청·저장·시계를 주입해 테스트한다(`features/preview/backfill.ts`).
  - 로컬: `supabase start`가 Edge Runtime 컨테이너를 띄운다. 새 함수는 스택 재시작 뒤에 보이고, 코드 수정이 안 보이면 `docker restart supabase_edge_runtime_moa`. 배포는 CI(`supabase functions deploy`).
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
| 웹 글꼴(`@font-face` + `unicode-range`) | CSS가 "이 글꼴 파일은 이 글자 범위용"이라고 선언하면 브라우저는 화면에 실제로 나온 글자의 조각 파일만 받는다. 한글 글꼴 전체(수 MB)를 한 번에 받지 않는 방법 | `public/fonts/pretendard-1.3.9/`(Pretendard 92조각), `src/app/+html.tsx`에서 CSS 연결. RN-web은 `Text`마다 글꼴을 직접 박아서 body를 물려받지 않음 → `WebFont`(`constants/theme.ts`)를 글자 컴포넌트에 넣는다 |

## 6-1. 네이티브 앱(Android·iOS) 빌드 — 웹과 무엇이 다른가

> 2026-12-01 "네이티브 출시 수정 범위" 조사에서 정리. 아직 네이티브 빌드는 한 번도 해 보지 않았다.

- **같은 TS 소스, 다른 번들.** Metro 번들러는 웹이면 `x.web.ts`를, Android·iOS면 `x.ts`(또는 `x.native.ts`, `x.android.ts`, `x.ios.ts`)를 고른다. Spring의 `@Profile("web")`과 비슷한데, 빈을 고르는 시점이 **런타임이 아니라 빌드 때**다. 지금 갈라 둔 파일은 8쌍이다: `app-tabs`, `oauth`, `use-color-scheme`, `app-badge`, `clipboard`, `kv-storage`, `offline-queue/storage`, `supabase/auth-storage`. 이 중 `app-badge.ts`·`clipboard.ts`는 네이티브 쪽이 아직 **빈 구현**이다.
- **CNG(Continuous Native Generation) / `expo prebuild`**: `android/`·`ios/` 폴더를 저장소에 두지 않는다. `app.json`의 설정과 **config plugin**을 읽어 빌드할 때마다 네이티브 프로젝트를 새로 만든다. Gradle 빌드 스크립트를 직접 고치지 않고, "빌드 파일을 고치는 코드"(config plugin)를 쓰는 것과 같다. `AndroidManifest.xml`에 intent-filter를 넣거나 iOS 타깃(Share Extension)을 추가하는 일도 config plugin으로 한다.
- **Expo 모듈(`modules/*`)**: 앱 안에 두는 Kotlin·Swift 코드와 그 TS 바인딩. JNI나 네이티브 라이브러리를 감싼 Java 클래스와 비슷하다. PRD 부록 A가 `share-ios`·`share-android`·`link-preview`·`ocr` 네 모듈을 계획한다. 웹에서는 CORS 때문에 못 하는 기기 미리보기(PREVIEW-02)와 기기 OCR(Vision·ML Kit)을 네이티브에서는 여기서 한다.
- **Development build(`expo-dev-client`)**: 네이티브 코드를 포함한 "디버그 APK"에 JS를 개발 서버에서 받아 실행한다. Expo Go 앱으로는 커스텀 네이티브 코드를 돌릴 수 없으므로, 공유 수신처럼 네이티브 코드가 들어가는 기능은 dev build로만 확인할 수 있다. 명령은 `docs/build-commands.md` 4·5장에 있다.
- **EAS Build/Submit**: Expo의 클라우드 CI. 프로필(`apps/app/eas.json`)마다 APK/AAB, 서명, 환경변수가 다르다. Jenkins 잡 + 서명 키 보관소에 해당한다. 웹의 `EXPO_PUBLIC_*` 값은 Vercel이 아니라 **EAS 환경변수**로 넣는다.
- **딥링크 스킴 `moa://`**: 웹의 URL 라우팅을 앱 밖에서 여는 입구다. OAuth 복귀(`moa://auth/callback`, `features/auth/oauth.ts`)에 쓰고, Supabase Redirect URLs에 등록해야 한다. 앱이 없을 때 웹으로 떨어지는 `https` 링크(Android App Links / iOS Universal Links)는 도메인에 검증 파일(`assetlinks.json`, `apple-app-site-association`)을 올려야 한다.
- **`npx expo run:ios`가 하는 일**: Gradle/Maven의 `bootRun`처럼 빌드부터 실행까지 한 번에 한다. ① prebuild로 `ios/` 생성 → ② `pod install`(CocoaPods = iOS의 Maven 의존성 관리자) → ③ Xcode Debug 빌드 → ④ 시뮬레이터에 설치 → ⑤ Metro(JS 개발 서버) 실행. 네이티브 쪽이 바뀌지 않았다면 이후에는 `pnpm start`로 JS만 다시 받는다(핫 리로드). 절차는 `docs/build-commands.md` 5장.
- **시뮬레이터 vs 실기기 네트워크**: iOS 시뮬레이터는 Mac 위에서 도는 프로세스라 `127.0.0.1`이 Mac 자신이다 → 로컬 Supabase에 그대로 붙는다. 실물 iPhone에서 `127.0.0.1`은 폰 자신이라 Mac의 사설망 IP가 필요하다(`pnpm env:lan`). `EXPO_PUBLIC_*` 값은 번들할 때 코드에 박히므로, 바꾼 뒤에는 Metro 캐시를 지우고 다시 시작한다(`pnpm start -c`). Spring의 `@Value`가 컴파일 때 상수로 박히는 것과 비슷하다.
- **딥링크로 화면 열기**: `moa://share?url=…`를 열면 expo-router가 `/share` 라우트로 연결한다. 웹의 URL과 같은 경로 체계라, OS 공유 시트를 붙이기 전에도 공유 흐름을 시뮬레이터에서 확인할 수 있다(`xcrun simctl openurl booted …`).
- **공유 수신이 웹과 정반대인 점**: 웹은 브라우저가 `/share?url=…`로 **페이지를 열어 준다**(`share.tsx`가 쿼리를 읽음). Android는 `ACTION_SEND` Intent의 `EXTRA_TEXT`를 Activity가 받는다. iOS는 **별도 프로세스인 Share Extension**이 받는데, 본 앱을 직접 열 수 없고(RULE-08) 메모리 제한이 빡빡하다. 그래서 App Group(앱과 확장이 같이 쓰는 저장소·Keychain)에 저장해 두고 본 앱이 나중에 처리한다(SHARE-05·08, AUTH-03). `share-intake.ts`·`share-flow.ts`의 판단 로직은 순수 TS라 그대로 쓰고, **입력을 받는 경로만 플랫폼별로 바꾸면 된다**.

## 7. Vercel 배포

- `vercel.json`: 빌드 명령, 산출물 폴더(`apps/app/dist`), `rewrites`(nginx `try_files`와 비슷), 보안 헤더, `ignoreCommand`(dev 브랜치만 빌드).
- 새 동적 화면을 추가하면 **rewrite와 `sw.js` 매핑 둘 다** 추가해야 새로고침·오프라인에서 열린다(M3 `/items/:id/input`).
  - 정적 내보내기(`output: static`)는 `/notes/[id]`를 `notes/[id].html` **파일 하나**로 만든다. 앱 안에서 누르면 JS 라우터가 처리해 문제없지만, 주소로 바로 들어오면(초대 링크를 카톡에서 열기, 새로고침) Vercel이 `notes/abc.html`을 찾다 404를 낸다. Spring MVC로 치면 `@GetMapping("/notes/{id}")`가 없어 정적 리소스 핸들러만 도는 상태 — rewrite가 "이 패턴은 저 파일로"를 알려 준다.
  - M7(공유 노트)에서 `/notes/:id`·`/notes/:id/members`·`/notes/:id/items/:itemId`·`/invite/:token`을 빠뜨려 초대 링크가 404였다(2026-12-03 수정, `vercel.json`·`apps/app/public/sw.js` `DYNAMIC`). 로컬 확인은 `vercel.json`의 rewrite를 그대로 읽는 정적 서버로 `curl` 상태 코드를 본다.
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
보관함(index.tsx) — (2026-12-01부터 웹은 자동 이동 없음)
  배너 [지금 입력하기] → inputGate.begin(pending 순서)
      → /items/{첫 id}/input?via=gate  ("1/3")                          features/items/input-gate.ts
S-INPUT [완료]   → updateItem(대기열) → inputExit: 게이트면 다음 pending, 아니면 뒤로/보관함
S-INPUT [나중에] → inputExit: 게이트면 이번 세션 해제(메모리), 다음 콜드 스타트에 다시
"정보 입력 필요" 카드 → itemHref → input?via=card                       features/items/item-href.ts
배지: _layout.tsx → badgeValue(로그인 상태, 조회 여부, pending 수) → navigator.setAppBadge
```

### M4 링크 미리보기 (PREVIEW-01/03/05, RULE-01)

```
아이템 목록 변화(_layout.tsx useItemsSideEffects)
  → pickMetadataTargets: 개방형 + og 없음 + 기다리는 중 아님, 최근순 5개      features/preview/open-metadata.ts
  → requestOpenMetadata → functions.invoke('fetch_open_metadata')             features/preview/metadata-api.ts
      Edge Function: 사용자 확인(401) → fetchOpenMetadata                     supabase/functions/fetch_open_metadata/index.ts
        폐쇄형? → skipped(요청 없음) / 내부 주소? → skipped                    supabase/functions/_shared/open-metadata.ts
        GET(redirect: manual) → 3xx면 Location으로, 단계마다 다시 검사
        HTML을 </head>까지(≤2MB, 5초) → og:title·og:image·og:site_name
  → 결과를 대기열 update(og_image_url, og_title_suggestion)                    features/preview/use-open-metadata.ts
      + 기기에 "언제 다시 물을지" 기록 (7일 / 일시 실패 1시간)
화면: Thumbnail → pickThumbnail(스크린샷 > 기기 미리보기 > og > 블록)          features/preview/thumbnail.ts
        이미지 실패·10초 초과 → 플랫폼 블록                                    features/preview/components/thumbnail.tsx
      S-INPUT 제목 칸: 안 건드렸고 비었으면 og 제목(60자) 제안                 features/items/components/item-form.tsx
```

- **"상태 복사 없이 늦게 온 값 반영"**: 제목 칸은 `titleEdit`(사용자가 친 값, 처음엔 `null`)만 상태로 두고, 화면 값은 `titleEdit ?? 저장된 제목 ?? 제안`으로 **계산**한다. 제안이 나중에 와도 effect로 state를 덮어쓸 필요가 없다(React 린트 `set-state-in-effect` 회피). Spring으로 치면 필드에 복사해 두지 않고 getter에서 우선순위대로 고르는 것.
- **플랫폼별 이미지 컴포넌트**: `thumbnail-image.web.tsx`(브라우저 `<img referrerPolicy="no-referrer">`) / `thumbnail-image.tsx`(네이티브 expo-image). 6-1장의 `*.web.tsx` 분기와 같은 방식.

### M5-1 스크린샷 (SHOT-01~06, ITEM-07)

```
[+ 추가] → <input type=file> (shot-picker.web.tsx)
  → prepareShot: canvas로 긴 변 1600px·JPEG 80%                         features/shots/image-prepare.web.ts
  → IndexedDB(moa-shot-blobs)에 shotId로 보관 + OCR 작업 등록            features/shots/shot-blobs.web.ts, shots-api.ts
  → 대기열 shot_add (화면에 바로 "대기"로 보임)                          lib/offline-queue/queue.ts
  → [연결되면] sendOp: Storage 업로드 → item_shots 행                    features/items/item-remote.ts
       DB 트리거: 10장·경로 검사 / items.ocr_text 합본 재계산            supabase/migrations/20261202000000_m5_shots.sql
  → [따로] OCR 작업: Tesseract.js 웹 워커 → shot_ocr (업로드 전이면 shot_add에 합침)   features/shots/ocr-jobs.ts, ocr.web.ts
  → 업로드·OCR 끝난 장의 기기 이미지 삭제
표시: item_shots → createSignedUrls(1시간) → <Image>                     useShotUris
삭제: × → 5초 숨김(실행 취소) → shot_delete → Storage 파일 → 행           use-undoable-delete.ts
아이템 삭제: Storage 폴더 나열 → 전부 삭제 → items 행 삭제(행 cascade)
```

- **Supabase Storage ≈ S3 + 버킷 정책**: 파일 경로의 첫 폴더가 `auth.uid()`일 때만 읽기·쓰기를 허용하는 정책이 `storage.objects`에 걸려 있다(RLS와 같은 방식). 비공개 버킷이라 `getPublicUrl`로는 못 보고, **서명 URL**(만료 있는 임시 주소, S3 presigned URL과 같음)로만 본다. SQL로 `storage.objects`를 지우는 것은 막혀 있어 파일 삭제는 반드시 Storage API로(006 테스트).
- **DB 트리거로 파생값 유지**: `items.ocr_text`는 장별 글자의 합본이라, 앱이 계산해 저장하면 기기·시점마다 어긋날 수 있다. 장이 바뀔 때마다 DB 트리거가 다시 계산한다 — JPA `@PostPersist`로 하던 일을 DB가 트랜잭션 안에서 보장하는 셈. 트리거 함수는 호출한 사용자 권한(security invoker)으로 돌아 RLS가 그대로 적용된다. 주의: 트리거 **안에서 부르는 다른 함수**는 호출자에게 EXECUTE 권한이 필요하다(그래서 계산을 트리거 함수 안에 넣음).
- **IndexedDB에 Blob 저장**: localStorage는 문자열·5MB 한도라 이미지에 못 쓴다. IndexedDB는 Blob을 그대로 넣을 수 있는 브라우저 내장 키-값 DB(비동기). 업로드 전 이미지를 여기 두고 대기열에는 id만 담는다 — 메시지 큐에 큰 페이로드 대신 S3 키를 넣는 것과 같은 패턴.
- **Web Worker + WebAssembly**: Tesseract는 C++ OCR 엔진을 wasm으로 컴파일한 것. 무거운 계산을 메인 스레드에서 하면 화면이 멈추므로 별도 스레드(Web Worker, Java의 별도 스레드풀)에서 돈다. `await import('tesseract.js')`(동적 import)로 **첫 사용 때만** 코드를 받는다 — 번들 코드 분할.
- **canvas 리사이즈**: `createImageBitmap`(디코드, EXIF 회전 반영) → `<canvas>`에 줄여 그리기 → `toBlob('image/jpeg', 0.8)`. 서버로 원본을 보내지 않고 기기에서 줄인다.
- **비동기 초기화 순서 함정**(리뷰에서 찾은 데이터 유실 결함): 앱 시작 직후 대기열은 IndexedDB에서 **아직 불러오는 중**이라 메모리에서는 비어 보인다. 이때 "대기열에 없는 이미지는 지운다"를 돌리면 업로드 전 이미지를 전부 지운다. 그래서 정리는 `queueReady()`(불러오기 완료 Promise)를 기다리고, 이미지 목록을 먼저 읽은 뒤 대기열을 나중에 읽는다(`features/shots/blob-cleanup.ts`). Spring으로 치면 `@PostConstruct`가 끝나기 전 빈을 쓰는 문제와 비슷하다 — "준비됐다" 신호를 명시적으로 기다려야 한다.
- **같은 이름 파일의 플랫폼 분기 함정**: `image-prepare.web.ts`가 `./image-prepare`를 import하면 웹에서는 **자기 자신**으로 해석된다(Metro가 `.web.ts`를 먼저 고름). 공통 로직은 다른 이름(`resize.ts`)으로 뺀다.

### M5-2 사진 앱 공유·병합·클립보드 (SHARE-02, CLIP-01~04)

```
[갤러리 공유 → 모아] 브라우저가 POST /share (multipart: title·text·url·shots[])
  → 서비스 워커 fetch 핸들러가 가로챔(서버로 안 감)                         public/sw.js handleShare
      이미지 앞 10장 → IndexedDB moa-share-inbox[id]
      303 → GET /share?title&text&url&files=<id>  (POST 재전송 방지 — PRG 패턴)
  → /share 화면: parseShare(files 포함) → 아이템 생성                        app/share.tsx, features/share/share-intake.ts
      → attachSharedImages: 보관함 꺼내기 → addShots(1600px JPEG, 대기열) → 보관분 삭제   features/share/share-images.ts
[병합] 보관함: findMergeCandidate(5분·링크만/스크린샷만·거절·대기 중 제외)    features/merge/merge-candidates.ts
  [하나로 합치기] → Storage 복사 → rpc('merge_items') → 옛 폴더 삭제           features/merge/merge-api.ts
       RPC: 잠금 → 장 이동·경로 변경 → 메모·카테고리·제목 승계 → 스크린샷 아이템 삭제 (한 트랜잭션)
  [아니요] → 기기 기록 + dismissed_merges
```

- **서비스 워커 = 브라우저 안의 프록시(필터)**: 같은 출처 요청을 가로채 응답을 대신 만들 수 있다. Spring의 `Filter`/`HandlerInterceptor`가 컨트롤러 앞에서 요청을 처리하는 것과 비슷하지만, **사용자 기기 안**에서 돈다. 그래서 공유 이미지를 서버에 보내지 않고 기기에 보관할 수 있다.
- **303 See Other (PRG 패턴)**: POST를 처리한 뒤 GET 주소로 보내 새로고침해도 POST가 다시 가지 않게 한다 — Spring MVC의 `redirect:` + Post/Redirect/Get과 같다.
- **Postgres 함수(RPC) = `@Transactional` 서비스 메서드**: `merge_items`는 여러 테이블 변경을 한 트랜잭션으로 묶는다(실패하면 전부 롤백). `select … for update`로 두 행을 잠그고, 교착을 피하려 항상 id 순서로 잠근다. 앱은 `supabase.rpc('merge_items', {…})`로 부른다(PostgREST가 `POST /rest/v1/rpc/merge_items`로 노출).
- **DB와 파일 저장소는 한 트랜잭션으로 묶을 수 없다**: 그래서 "복사 → DB → 옛 것 삭제" 순서로 **어느 단계에서 실패해도 DB가 없는 파일을 가리키지 않게** 설계한다(최악은 고아 파일). 분산 트랜잭션 대신 보상 작업으로 일관성을 맞추는 사가(Saga) 패턴의 작은 형태.
  - **"오류 응답" ≠ "실패"**: 서버는 커밋했는데 응답만 끊길 수 있다(타임아웃). 이때 보상 작업(복사본 삭제)을 하면 오히려 데이터를 망가뜨린다 → 결과를 다시 조회해 커밋 여부를 확인한 뒤 보상한다(`features/merge/merge-api.ts` `mergeCommitted`). Spring에서 결제 API 타임아웃 뒤 바로 취소하지 않고 상태를 조회하는 것과 같다.
  - **낙관적 확인**: 파일을 복사한 장 목록을 RPC에 넘겨 서버가 같은지 확인한다(다르면 거부) — JPA `@Version`처럼 "내가 본 상태 그대로일 때만" 반영.
- **security invoker vs definer**(결함 수정에서 배운 것): invoker 함수는 **호출한 역할의 권한**으로 돈다. 사용자 삭제 연쇄는 Auth 전용 역할(`supabase_auth_admin`)로 돌아 `items` 권한이 없어 트리거가 실패했다. definer는 함수 소유자 권한으로 돈다(Java의 `doPrivileged`와 비슷) — 그래서 계산 범위를 좁게(바뀐 행의 아이템 합본만) 유지해야 안전하다.

### UI 정리 · 링크+스크린샷 저장 · 마이페이지 CAT-02 (M6 전)

```
[홈 레이아웃] SafeAreaView(flex 1, 세로)
  ├ View top (flexShrink 0)  헤더(MOA·버튼) · 배너 · 칩 · 상태 탭   ← 줄어들지 않음
  └ FlatList (flex 1)        남은 높이만 차지, 그 안에서 스크롤      app/(tabs)/index.tsx
[링크 추가] 사진 선택 → 초안(기기 메모리, blob: 미리보기)            features/shots/draft-shots.ts, components/draft-shot-strip.tsx
  [저장] → createItem(대기열) → addShots(1600px JPEG, 대기열)        features/items/new-item-save.ts
  [기존 항목 열기] → 고른 장은 기존 항목에 (서버 장 수 다시 읽고 10장 안에서)
[카테고리 관리] /categories → supabase.from('categories').insert/update/delete, rpc('reorder_categories')
  서버: check(1~10자·공백) · unique(중복) · before insert 트리거(30개·맨 뒤 순서) · FK on delete set null(미분류)
```

- **flex 레이아웃 = Swing `BorderLayout`의 CENTER 같은 것**: 세로 방향 부모 안에서 `flex: 1`인 자식이 "남은 높이"를 가져가고, 나머지는 자기 내용 높이만 쓴다. 목록에 `flex: 1`이 없으면 목록이 내용 높이(카드 34개)만큼 커지려 하고, 브라우저는 형제들을 줄여(`flexShrink`) 맞추려다 칩 줄이 눌렸다. 그래서 "목록만 `flex: 1`, 위 영역은 `flexShrink: 0`"이 정답. 화면이 깨질 때는 개발자 도구에서 요소 높이를 직접 재 보면 원인이 바로 보인다(이번에 칩 줄 36px → 17px).
- **`Link asChild`**: expo-router의 `Link`는 웹에서 `<a>`(글자 요소)로 그려져 높이·정렬 스타일이 안 먹는다. `asChild`를 주면 링크 동작만 자식(`Pressable` = div)에 입힌다 — 버튼 모양은 자식이, 이동은 Link가. 주의: 이때 자식에 **스타일 배열**을 주면 오류가 나므로 `StyleSheet.flatten`으로 하나로 편다(`app/settings.tsx`).
- **저장 전 데이터는 화면 상태로만**: 아직 아이템이 없으니 스크린샷을 대기열에 넣을 수 없다. 고른 파일(Blob)을 React 상태로 들고 있다가, 저장 버튼에서 "아이템 생성 → 스크린샷 붙이기"를 차례로 한다. 미리보기용 `URL.createObjectURL`은 메모리를 잡으므로 목록이 바뀌거나 화면을 떠날 때 `revokeObjectURL`로 푼다(`useEffect` 정리 함수 = `@PreDestroy`).
- **확장 자리 남기기**: 초안 장에 `origin`('picked' / 예정 'link')을 두고 규칙(링크 장은 맨 앞 1장)만 먼저 테스트했다. 기능 자체는 PRD 절대 원칙과 충돌 소지가 있어 오픈 이슈로 남겼다 — "규칙이 정해지기 전에는 데이터 모양만 열어 둔다".
- **DB가 규칙을 강제하는 세 가지 도구**: ① `check` 제약(이름 길이·공백) = Bean Validation이지만 DB 안에서, ② `unique`(중복) = 유니크 인덱스, ③ `before insert` 트리거(30개 제한·순서 번호 채우기) = JPA `@PrePersist` 콜백과 비슷하지만 **어느 클라이언트가 넣어도** 실행된다. 화면 검사(`category-rules.ts`)는 사용자에게 먼저 알려 주는 용도일 뿐, 최종 판단은 서버다.
- **advisory lock = 이름 붙인 `synchronized` 블록**: "개수를 세고 30 미만이면 넣기"는 두 요청이 동시에 세면 둘 다 29를 보고 31개가 된다. `pg_advisory_xact_lock(키)`로 같은 사용자의 추가를 한 줄로 세운다(트랜잭션이 끝나면 자동 해제). 테이블 전체를 잠그지 않고 "사용자별 키"만 잠그므로 다른 사용자는 기다리지 않는다.
- **순서 변경을 RPC로 한 번에**: 행마다 `update`를 여러 번 보내면 중간에 끊겼을 때 순서가 섞인다. `reorder_categories(ids)`가 한 트랜잭션에서 내 카테고리를 잠그고, **보낸 목록이 서버 목록과 같을 때만** 0부터 다시 번호를 매긴다(다른 기기에서 그 사이 추가·삭제했으면 거부) — M5-2 병합의 낙관적 확인과 같은 생각.
- **"테스트가 정말 그걸 검증하나?" 확인하기(돌연변이 테스트)**: 경합 테스트를 쓴 뒤, 로컬 DB에서만 잠금 줄을 뺀 함수로 바꿔 돌려 테스트가 **실패하는지** 봤다(5개가 모두 들어가 실패 → 테스트가 잠금을 지킨다). 그리고 원래 함수로 되돌렸다. 통과하는 테스트가 "아무것도 안 지키는" 테스트일 수 있어서, 중요한 보호 장치는 이렇게 한 번 깨뜨려 본다.
- **렌더 시점 값 vs ref (연타 방지)**: React 상태(`busy`)는 다음 렌더에서야 바뀐다. 버튼을 두 번 빠르게 누르면 두 번 다 옛 값(false)을 본다. `useRef`는 즉시 바뀌는 변수라 "실행 중" 표시로 쓴다 — Java로 치면 화면 상태는 다음 프레임에 반영되는 값, ref는 `AtomicBoolean` 같은 즉시 플래그.
- **오류 코드 → 문구**: PostgREST는 Postgres 오류 코드를 그대로 돌려준다(`23505` unique 위반, `23514` check 위반, 함수가 `raise exception 'CATEGORY_LIMIT…'`으로 던진 메시지). `categoryErrorOf`가 이것을 화면 문구 종류로 바꾼다 — Spring의 `@ControllerAdvice`가 `DataIntegrityViolationException`을 사용자 메시지로 바꾸는 것과 같은 자리.

### M6 검색 · 다시 볼 때가 됐어요 (SEARCH-01~04, RESURF-01·02)

```
[검색] 입력 → 250ms 멈추면(useDebouncedValue) → useInfiniteQuery                hooks/use-debounced-value.ts, features/search/search-api.ts
  → supabase.rpc('search', {q, category_id, has_reminder, done_only, limit, offset})   features/search/search-request.ts
  → PostgREST POST /rest/v1/rpc/search → SQL 함수 public.search (security invoker = 호출자 RLS)
       params(검색어 이스케이프·사용자) → item_hits ∪ note_hits ∪ note_item_hits → 우선순위·최근순 정렬 → limit/offset
  → 결과 카드 "메모에서 일치" / "공유 노트 · 제주 3박 4일 · 댓글에서 일치"          features/search/components/search-view.tsx
[다시 보기] 홈: resurfaceItems(21일·미완료·제목 있음, 오래된 순 3개)               features/items/resurface.ts
  상세 열림 → markItemViewed: 진행 중 목록 읽기 취소 → 캐시 먼저 갱신 → PATCH → 다시 반영
```

- **RPC = 엔드포인트가 된 SQL 함수**: `create function public.search(...)`를 만들면 PostgREST가 `POST /rest/v1/rpc/search`로 자동 노출한다. Spring이라면 Controller·Service·Repository를 SQL 함수 하나로 합친 셈. 여러 테이블을 `union all`로 합치고 정렬·쪽 나누기까지 DB 안에서 끝내 왕복 1번으로 끝난다.
- **`security invoker` vs `definer`**: invoker는 호출한 사용자 권한으로 돌아 RLS가 그대로 적용된다 — "내 아이템·멤버인 노트만"을 함수가 따로 검사하지 않아도 DB가 보장한다(JPA 쿼리마다 사용자 조건이 자동으로 붙는 Hibernate Filter와 비슷). 그래도 `user_id = auth.uid()` 조건을 직접 걸어 두면 인덱스로 범위를 좁혀 빨라진다.
- **SQL 함수의 이름 충돌**: 함수 인자 `category_id`와 컬럼 `items.category_id`가 같은 이름이면 SQL 함수에서는 **컬럼이 이긴다**. 그래서 인자는 `search.category_id`처럼 함수 이름으로 한정한다. `limit`·`offset`은 예약어라 `"limit"`처럼 따옴표가 필요하다.
- **LIKE 이스케이프**: 사용자가 `%`를 검색하면 와일드카드가 아니라 글자 `%`를 찾아야 한다 → `\%`로 바꾼다(JPA `LIKE ... ESCAPE`와 같은 문제).
- **pg_trgm 인덱스와 한국어**: trigram(3글자 조각) 인덱스는 3글자보다 짧은 검색어에는 쓰이지 않는다. 대신 "내 것"으로 먼저 좁히면(사용자 인덱스) 5,000개를 훑어도 수십 ms라 충분했다 — 측정으로 결정(`pnpm test:perf`).
- **디바운스**: 입력이 250ms 멈춘 뒤에만 값을 넘긴다(`setTimeout`을 매 입력마다 다시 거는 것). 타이핑마다 서버를 부르지 않는다 — Spring 쪽에서 요청을 묶는 rate limit과 비슷한 목적을 클라이언트에서.
- **무한 스크롤 = offset 쪽 나누기**: `useInfiniteQuery`가 쪽 목록을 들고, 끝에 닿으면 `offset = 받은 쪽 수 × 30`으로 다음 쪽을 부른다(Spring Data `Pageable`의 page·size). 정렬에 `id`까지 넣어 같은 시각의 행도 쪽마다 순서가 바뀌지 않게 했다.
- **낙관적 갱신의 경합**: 화면 캐시를 먼저 바꾸고(PATCH 전) 서버에 보내는 방식은 빠르지만, 그 사이 끝난 "옛 목록 읽기"가 캐시를 되돌릴 수 있다. React Query 권장 순서: `cancelQueries`(진행 중 읽기 취소) → `setQueryData` → 요청 → **끝나면 `invalidateQueries`로 다시 읽기**. 마지막 단계가 빠지면, 취소한 읽기가 다른 목적(예: 업로드 직후 새 항목 반영)이었을 때 그 내용까지 버려진다(리뷰에서 지적). Spring으로 치면 캐시 무효화(`@CacheEvict`)를 쓰기 뒤에 두는 것. 브라우저 확인에서만 드러났고, 통합 테스트로 고정했다(수정을 빼면 실패).
- **성능 테스트를 따로 돌리는 이유**: 대량 데이터를 넣는 테스트가 다른 통합 테스트와 동시에 돌면 DB 부하로 서로 시간 초과가 나고 측정값도 왜곡된다 → `__perf__` + `maxWorkers: 1` 별도 설정.

### M7 공유 노트 (NOTE-01~12)

```
[목록] rpc('my_notes') → 카드(멤버 아바타·수·항목 수·마지막 활동)                 app/(tabs)/notes.tsx
[상세] notes·note_members(+profiles)·note_items(+likes, comments count)·note_activities 조회   features/notes/notes-request.ts
       쓰기 → RLS 검사 → (트리거) note_activities 기록 → Realtime 발행
       다른 멤버 화면: subscribeNote(활동 INSERT·노트 UPDATE·좋아요·댓글) → 해당 목록 다시 읽기   features/notes/notes-realtime.ts
[메모] rpc('update_note_memo', {memo, base_updated_at}) → 마지막 저장이 이김 + conflict      features/notes/components/memo-editor.tsx
[초대] rpc('create_invite') → /invite/{token} → (로그아웃이면 기기에 보관 → 로그인) → rpc('accept_invite')   app/invite/[token].tsx
```

- **트리거로 활동 기록 = 도메인 이벤트를 DB가 발행**: "좋아요를 누르면 활동 한 줄"을 앱에서 두 번 쓰지 않고, `note_item_likes`에 행이 들어가면 트리거가 `note_activities`에 남긴다. Spring의 `@TransactionalEventListener`와 비슷하지만 같은 트랜잭션 안에서, **어느 클라이언트가 써도** 빠지지 않는다. 활동 표는 사용자가 직접 쓸 수 없게(`revoke insert`) 막고, 트리거 함수만 `security definer`로 쓴다.
- **`now()` vs `clock_timestamp()`**: Postgres `now()`는 "트랜잭션 시작 시각"이라 한 트랜잭션 안에서는 몇 번 불러도 같다(테스트가 한 트랜잭션이라 순서·충돌 판정이 깨진 원인). 실제 시각이 필요하면 `clock_timestamp()`. Java로 치면 요청 시작 때 고정한 `Instant`와 매번 `Instant.now()`의 차이.
- **Supabase Realtime = DB 변경 로그(WAL)를 웹소켓으로**: 발행(publication)에 넣은 표의 변경을 구독자에게 보내고, 구독자 권한(RLS)으로 볼 수 있는 행만 보낸다. Spring의 STOMP/WebSocket 브로커와 비슷한 역할을 DB가 직접 한다. 함정: 채널이 열려도(SUBSCRIBED) "DB 구독 준비" 신호 전 변경은 오지 않는다. **DELETE 이벤트는 RLS를 거치지 않고 기본 키만 모든 구독자에게 간다** — 그래서 좋아요·댓글 표는 발행하지 않고, 바뀌면 트리거가 부모(노트 항목) 행을 건드려 "이 노트의 항목 UPDATE"(노트로 거르고 RLS도 적용)로 알린다. 발행 대상은 "앱이 실제로 구독하는 표"로 최소화.
- **마지막 저장이 이김 + 충돌 알림(낙관적 동시성의 느슨한 형태)**: JPA `@Version`은 충돌이면 저장을 **거부**한다. 노트 메모는 PRD대로 **저장은 하고** "누가 방금 고쳤는지"만 알린다 — 편집을 시작할 때 본 수정 시각(base)을 보내 서버가 그 뒤에 다른 사람이 저장했는지 판단한다.
- **초대 토큰**: `gen_random_bytes(18)`의 16진수(추측 불가) + 유효기간 + 재생성 시 이전 링크 무효. 로그인 전이면 토큰만 기기에 보관했다가 로그인 후 이어서 — Spring Security의 `SavedRequest`(로그인 후 원래 가려던 곳으로)와 같은 생각.
- **복사본으로 담기**: 노트 항목은 원본 아이템을 참조하지 않고 제목·링크 등을 **복사**한다(`source_item_id`만 보관). 원본을 지워도 노트는 남고, 원본의 메모·스크린샷(개인정보)은 공유되지 않는다(RULE-06).
- **`void` 작업의 성공 신호**: "성공하면 값, 실패하면 undefined"는 값이 없는 작업에서 성공·실패가 구분되지 않는다(직접 추가 후 입력칸이 안 비워진 결함). `{ ok: true, value } | { ok: false }`처럼 결과를 감싸면 컴파일러가 구분을 강제한다 — Java의 `Optional`/`Either`와 같은 이유.

### 로그인 직후 이동 (AUTH-01·02, ITEM-03 웹 대체)

```
로그인 상태(useAuthRoute): loading → login → loading(프로필 조회) → onboarding → app
_layout.tsx useAuthTransitionRedirect: 'loading'은 건너뛰고 "마지막 확정 상태 → 새 상태"로 목적지 결정
  login → onboarding : /onboarding/profile      features/auth/auth-route.ts authTransitionTarget
  login|onboarding → app : /
  * → login : /login
  처음 열기(직전 없음, 웹 OAuth 복귀 포함) : initialRouteTarget — 주소가 그 상태에서 열 수 있으면 그대로,
    아니면 그 상태의 첫 화면(/, /login, /onboarding/profile). 내용 있는 /share·/invite/…·/privacy·/terms는 유지
  → 라우터 준비(useRootNavigationState().key) 후 setTimeout 0으로 router.replace
```

- **선언형 가드(Stack.Protected)의 함정**: "로그인 안 됐으면 이 화면들을 숨긴다"만 선언하면, 숨겨지는 순간 어디로 갈지는 라우터가 정한다. Spring Security의 `AuthenticationSuccessHandler`처럼 **로그인 성공 뒤 목적지는 명시적으로** 정하는 것이 안전하다(우리는 신규 가입자가 `/share`로 가는 결함을 겪었다).
- **중간 상태를 상태로 치지 않기**: 로그인 → (프로필 조회 중) → 프로필 입력처럼 사이에 로딩이 끼면 "직전 상태"가 로딩이 된다. 마지막으로 확정된 상태를 `useRef`에 들고 비교한다.
- **화면을 갈아 끼울 때의 타이밍**: 로딩 표시와 Stack을 번갈아 그리면 Stack이 새로 붙고, 그 직후 이동 명령은 라우터 준비 전이거나 라우터 자체 이동에 덮일 수 있다 → 준비 신호를 기다렸다가 다음 틱에 이동.
- **웹 OAuth 로그인은 항상 새 페이지 로드**: 카카오·Google을 거쳐 `redirectTo`(`window.location.origin`, `features/auth/oauth.web.ts`)로 돌아오면 앱이 처음부터 다시 뜬다. 그래서 "로그인 상태가 바뀐 순간" 이동 규칙(`authTransitionTarget`)은 타지 않고 "처음 열기"가 된다. 로컬 테스트 계정 로그인은 페이지를 새로 불러오지 않아 이 차이가 가려졌다. 신규 가입자가 `/`로 돌아오면 `/`(보관함)는 가드에 막혀 있고, 라우터가 열 수 있는 화면 중 내용 없는 `/share`를 골라 거기에 갇혔다(2026-12-03, `features/auth/auth-route.ts` `initialRouteTarget`로 수정). Spring으로 치면 세션 없는 요청이 보호 URL에 오면 `AuthenticationEntryPoint`가 로그인 페이지로 보내듯, **처음 진입한 주소도 상태별 허용 목록으로 검사**한다.
- **웹의 "콜드 스타트"**: 네이티브 앱은 종료 후 다시 열 때가 콜드 스타트지만 웹은 새로고침·새 탭·로그인 리다이렉트가 모두 콜드 스타트다. "앱을 열 때마다 하는 일"(ITEM-03 게이트)은 웹에서 훨씬 자주 일어나 방해가 될 수 있다.
- **배포와 같은 조건으로 재현하기**: 개발 서버(Metro)와 정적 빌드(SSG)는 동작이 다를 수 있다. `build:web` 결과를 Vercel과 같은 규칙(cleanUrls·rewrite)으로 띄우고, 로그인 세션은 저장소에 넣거나 탭 간 동기화 신호(BroadcastChannel)로 흉내 내 재현했다.

### M8 알림 · 웹 푸시 (REM-01~09, RESURF-03, NOTE-10)

```
[설정] 상세 S-REM → (처음이면 권한 요청, 거부해도 계속) → rpc('set_reminder') → reminder_plan(…, now())로 발송 시각 계산
                                                    features/reminders/components/reminder-section.tsx, save-flow.ts
[구독] Notification.requestPermission → pushManager.subscribe(VAPID 공개키) → push_tokens upsert(endpoint·p256dh·auth)
                                                    lib/web-push.web.ts
[발송] pg_cron(매분) → run_dispatch() → Vault(주소·비밀값) → pg_net POST → Edge Function dispatch_notifications
       → claim_due_reminders / claim_note_pushes (기록 먼저, 1회만) → 구독마다 암호화+VAPID 서명 → 푸시 서비스(FCM·Apple…)
                                                    supabase/functions/dispatch_notifications/index.ts, _shared/web-push.ts
[수신] 브라우저가 서비스 워커를 깨움 → 'push' → showNotification → 'notificationclick' → /items/[id] 열기
                                                    public/sw.js
[화면] 알림 탭(예정·받은 50개) · 탭 배지(7일) · 홈 다가오는 알림(14일, 2개) · 노트 알림 토글
```

- **왜 SSE·Realtime이 아니라 Web Push인가**: SSE·웹소켓(Supabase Realtime)은 **페이지가 열려 있는 동안만** 받는다. Spring의 `SseEmitter`도 연결된 클라이언트에게만 보낸다. 앱을 닫은 사람에게 "내일이에요"를 보내려면 브라우저·OS가 대신 연결을 유지하는 **푸시 서비스**(Chrome = FCM, Safari = Apple, Firefox = Mozilla)를 거쳐야 하고, 받으면 OS가 우리 **서비스 워커**를 잠깐 깨운다.
- **VAPID = "이 구독에 보낼 수 있는 서버는 우리뿐"**: 구독할 때 브라우저에 우리 **공개키**를 주고, 보낼 때 **비밀키로 서명한 JWT**(ES256, `aud` = 푸시 서비스 주소, `exp` 12시간)를 `Authorization: vapid t=…, k=…`로 붙인다. 푸시 서비스는 공개키로 서명을 확인한다 — Spring Security의 JWT 리소스 서버가 서명 키로 토큰을 검증하는 것과 같은 구조인데, 검증하는 쪽이 푸시 서비스다. 공개키는 웹 번들(`EXPO_PUBLIC_…`)에, 비밀키는 함수 시크릿에만.
- **메시지 암호화(RFC 8291)**: 브라우저가 구독 때 준 공개키(`p256dh`)·비밀(`auth`)로 **매번 새 임시 키**를 만들어 ECDH → HKDF로 내용 키를 뽑고 AES-128-GCM으로 암호화한다. 그래서 푸시 서비스(구글·애플)는 내용을 못 본다. Java라면 `KeyAgreement("ECDH")` + HKDF + `Cipher("AES/GCM")` 조합. 외부 패키지 없이 WebCrypto(`crypto.subtle`)로 구현해 Deno(Edge Function)와 Node(Jest)에서 같은 코드를 쓴다. 테스트는 구현을 거꾸로 부르지 않고 **node:crypto로 따로 짠 복호화**로 풀어 본다(브라우저 역할).
- **pg_cron + pg_net + Vault = DB 안의 `@Scheduled` + `RestTemplate` + 비밀 저장소**: `cron.schedule('* * * * *', 'select public.run_dispatch()')`가 매분 함수를 부르고, `net.http_post`가 비동기로 HTTP 요청을 보낸다(트랜잭션이 커밋돼야 실제로 나감 — 테스트는 커밋 전 대기열 `net.http_request_queue`를 보고 확인). 주소·비밀값은 저장소가 아니라 **Vault**(암호화 저장)에 둔다. Edge Function은 사용자 JWT 대신 이 비밀값 헤더로 호출자를 확인한다(서버 간 호출의 공유 비밀).
- **"먼저 기록하고 보낸다" = 최대 1회(at-most-once)**: 발송 기록 `(reminder_id, fire_at)` 유니크 insert가 성공한 것만 보낸다 → 크론이 겹치거나 서버가 멈췄다 돌아와도 같은 알림이 두 번 나가지 않는다(REM-04). 대가는 "기록 후 푸시 실패 = 재시도 없음". Spring Batch의 재시작 가능 Step과 반대 선택이고, 메시지 브로커의 at-most-once vs at-least-once 선택과 같다(web-mvp W-5).
- **`for update skip locked`**: 두 실행이 동시에 같은 행을 잡지 않게 잠긴 행은 건너뛴다 — 작업 큐 테이블의 표준 패턴(JPA `@Lock(PESSIMISTIC_WRITE)` + `SKIP LOCKED` 힌트).
- **시간은 인자로 주입한다**: `set_reminder`는 `now()`로 부르지만 계산은 `reminder_plan(…, p_at)`에 맡겨, 테스트가 "UTC 23:30 = 서울 다음 날 08:30" 같은 경계를 실행 시각과 무관하게 고정해 확인한다. Java의 `Clock` 주입과 같은 이유.
- **"매달"의 함정**: 1/31 + 1개월 = 2/28, 그 다음을 2/28 + 1개월로 하면 3/28로 밀린다 → 매번 **기준일에서 k개월**로 다시 계산(`reminder_repeat_at`). `LocalDate.plusMonths`도 말일 보정을 하지만 누적하면 같은 문제가 생긴다.
- **SSRF·RULE-01 관점**: 구독 주소는 사용자가 넣는 값이라 "https면 보낸다"로는 SNS·내부 주소로의 요청을 막지 못한다 → 푸시 서비스 호스트 **허용 목록**. 통합 테스트는 허용 목록 밖 주소를 가진 구독을 만들고 그 주소로 TCP 연결이 0건인지 본다.
- **서비스 워커의 `notificationclick`**: 앱이 닫혀 있으면 `clients.openWindow`, 열려 있으면 그 창을 `focus` + `navigate`. 알림 데이터의 경로는 우리 앱 안 경로만(`/`로 시작, `//` 아님) 허용해 알림으로 다른 사이트를 열지 않게 한다.
- **iPhone 제약**: iOS Safari는 **홈 화면에 추가한 PWA에서만** 웹 푸시를 받는다(일반 탭에는 `PushManager`가 없음) → 안내 문구로 설치를 유도. 권한 요청은 반드시 사용자 탭(버튼) 안에서.

### M9-1 마이페이지 설정 · 시간대 · 계정 삭제 (SET-02, PRD 12장, AUTH-04)

```
[알림 토글] Switch → profiles.notify_* update (RLS: 본인) → 낙관적 반영, 실패하면 되돌림   features/settings/settings-api.ts
            발송: dispatch_notifications가 받는 사람의 notify_* 를 읽어 꺼진 종류는 푸시만 건너뜀
[시간대]   앱 열 때 기기 시간대 ≠ profiles.timezone → 보관함 배너 → profiles.timezone update
            → (DB 트리거) 시간대 이름 확인 → recalc_reminders(옛 tz, 새 tz, now())          20261207000000_m9_settings.sql
[계정 삭제] 확인창 → functions.invoke('delete_account') → (Edge Function) 본인 확인
            → rpc prepare_account_deletion(노트 이전·삭제, 남의 노트 항목 삭제) → Storage 파일 삭제
            → auth admin 사용자 삭제 → profiles부터 연쇄 삭제 → 앱은 이 기기 세션만 정리       supabase/functions/delete_account
```

- **트리거로 "바뀌면 따라 바뀌는 값" 지키기**: 시간대를 바꾸는 길이 앱의 마이페이지·배너·(앞으로) 다른 화면 어디든, DB 트리거가 예정 알림을 다시 계산한다. Spring이라면 `@PreUpdate`/도메인 서비스 한 곳에 두는 것과 같은 목적이지만, **어느 클라이언트가 직접 update해도** 빠지지 않는다. `before` 트리거는 검증(없는 시간대 거부), `after` 트리거는 다른 표 갱신 — JPA의 `@PrePersist`(검증)와 이벤트 리스너(후속 처리) 구분과 비슷.
- **"이전 값"이 필요한 계산**: 기준일이 없던 반복 알림은 "만든 날"을 **옛 시간대**로 해석해야 같은 날짜가 된다. 트리거의 `old.timezone`/`new.timezone`으로 둘 다 받을 수 있다(Hibernate의 dirty checking으로 이전 상태를 보는 것과 비슷).
- **끄기 = 숨기기가 아니라 "보내지 않기"**: 알림 종류를 꺼도 서버 클레임(기록·묶음 상태)은 계속 진행하고 푸시 단계만 건너뛴다. 끈 동안 쌓인 일을 큐에 남겨 두면 다시 켤 때 한꺼번에 쏟아진다 — 메시지 소비를 멈추는 것(pause)과 소비하되 버리는 것(drop)의 차이.
- **계정 삭제는 "연쇄 삭제 + 예외 정리"**: 대부분의 표는 `on delete cascade`로 profiles를 따라 지워지지만, 소유권처럼 **남에게 넘겨야 하는 데이터**(공유 노트)는 연쇄 삭제하면 안 된다 → 삭제 전에 서버 함수가 넘기거나 지운다. FK가 막아 주기 때문에 정리를 빼먹으면 삭제 자체가 실패한다(안전한 실패). Spring Data의 `CascadeType.REMOVE`를 쓸지 말지 엔티티마다 정하는 것과 같은 판단.
- **Storage 파일은 SQL로 못 지운다**: 행은 연쇄 삭제돼도 실제 파일은 Storage API로 지워야 한다(`storage.protect_delete`). 그래서 Edge Function이 `<사용자 id>/` 폴더를 재귀로 나열해 지운다 — S3의 "객체 삭제는 DB 트랜잭션 밖"과 같은 문제.
- **"본인만"은 서버가 정한다**: 함수는 요청 본문의 사용자 id를 받지 않고, Authorization 토큰을 Auth 서버에 확인해 나온 id만 지운다. Spring Security에서 `@AuthenticationPrincipal`로 사용자를 꺼내고 `@RequestBody`의 id를 믿지 않는 것과 같다. 통합 테스트는 일부러 남의 id를 본문에 넣어 본다.
- **멱등(여러 번 불러도 안전)한 단계로 나누기**: (1) 정리 (2) 파일 (3) 사용자 삭제 — 중간에 실패해도 다시 부르면 남은 단계만 실제로 일을 한다. 분산 트랜잭션 대신 재시도 가능한 단계(saga의 보상 없이 "앞으로만")로 설계.
- **삭제 후 로그아웃**: 서버에 사용자가 없으므로 일반 로그아웃(서버에 세션 종료 요청)은 실패한다 → `signOut({ scope: 'local' })`로 이 기기 토큰만 지운다.

### M9-2 온보딩 (SET-03·04)

- **한 번만 보여 주기 = 기기 저장소 플래그**: `useState(() => kvGetSync(key) === null)` — 첫 렌더 때 한 번 읽고, 닫을 때 `kvSetSync(key, '1')`. 웹은 localStorage(`lib/kv-storage.web.ts`). 서버 칸을 만들지 않은 이유: 기기마다 다시 보여도 문제없고 DB 마이그레이션이 필요 없다. Spring으로 치면 세션·쿠키에 "공지 닫음"을 두는 것.
- **권한 요청은 사용자 클릭 안에서**: 브라우저는 `Notification.requestPermission()`을 사용자 동작(클릭) 안에서만 제대로 띄운다. 그래서 설명 시트의 [알림 켜기] 핸들러에서 곧바로 `enablePush`를 부른다(`features/onboarding/components/push-primer.tsx`). 앱을 열자마자 물으면 대부분 거부하고, 한 번 거부하면 사이트가 다시 물을 수 없다 — 그래서 SET-04가 "설명 먼저".
- **규칙은 순수 함수, 화면은 얇게**: 보여 줄 페이지·조건은 `features/onboarding/onboarding-rules.ts`(단위 테스트), 화면 컴포넌트는 그 결과만 그린다.

### M9 접근성 점검

- **글자 대비(WCAG AA)**: 글자와 배경의 밝기 비율이 4.5:1 이상(큰 글자 3:1). 같은 색이라도 배경이 밝은·어두운 화면에서 결과가 달라서, 글자색은 `Colors.light/dark`(`constants/theme.ts`)에 두고 `ThemedText`가 테마에 맞춰 고른다(`link` 예).
- **누르는 영역 ≠ 보이는 모양**: 바깥 `Pressable`을 44px로, 안쪽 `View`에 배경을 줘서 모양은 유지하고 누르기 쉽게(`features/items/components/chip.tsx`).
- 화면 낭독기 이름은 RN의 `accessibilityLabel`이 웹에서 `aria-label`로 바뀐다 — Spring 화면(Thymeleaf)에서 `aria-label`을 직접 쓰는 것과 같다.

### 출시 전 UI 개편 (상단 바·＋ 선택 창·다크 모드)

- **탭 공통 상단 바**: 웹 탭 레이아웃(`components/app-tabs.web.tsx`)에서 `<TopBar />`를 `<TabSlot />`(탭 화면 자리) 위에 둔다 — 어느 탭이든 같은 자리에 고정. Spring MVC의 공통 레이아웃(Thymeleaf layout의 header fragment)과 같다.
- **화면 어디서나 여는 창 = 작은 전역 상태**: ＋ 선택 창의 열림·단계는 zustand 스토어(`features/add/add-sheet-store.ts`) — 상단 바 버튼과 빈 보관함 버튼이 같은 `open('mine')`을 부른다. 서버 데이터가 아니라 화면 상태라 React Query가 아닌 zustand.
- **다크 모드 우선순위**: 사용자가 고른 값(`lib/theme-pref.ts`, localStorage) → 없으면 기기 설정(`useColorScheme`). 모든 색은 `useTheme()`이 이 결과로 `Colors.light/dark`를 고르므로 한 곳만 바꾸면 된다.
- **안쪽 스크롤 상자**: 바깥 `ScrollView` 안에 `maxHeight`를 준 `ScrollView`(`nestedScrollEnabled`) — 높이는 첫 카드의 `onLayout`으로 잰 값 × 5. 고정 px로 두면 글자 크기·기기에 따라 4.5개처럼 어긋난다.
- **SVG 아이콘**: `react-native-svg`가 웹에서는 `<svg>`로 그려진다. 아이콘 폰트 전체를 받지 않고 쓰는 것만 경로로 넣는다(`components/icon.tsx`).

### 운영 배포 준비 (배포 스위치·운영 CI·약관 화면)

- **브랜치 = 환경**: `dev` → 스테이징, `main` → 운영. Vercel은 `vercel.json`의 `ignoreCommand`(`scripts/vercel-ignore-build.sh`)가 브랜치 이름을 보고 빌드 여부를 정하고, 환경변수는 Vercel의 Preview(dev)·Production(main) 칸에서 따로 들어간다. Spring의 `application-staging.yml`·`application-prod.yml` 프로필을 배포 플랫폼이 골라 주는 것과 같다.
- **프로젝트 2개 = 각자 자기 Production만** (2026-12-03 수정): 한 저장소에 Vercel 프로젝트 둘(dugodugo-dev·dugodugo-prod)을 붙이면 push 한 번에 **두 프로젝트가 모두** 빌드를 시도한다. 그래서 배포 스위치를 브랜치 이름 목록이 아니라 "이 배포가 이 프로젝트의 Production인가"(`VERCEL_ENV`)로 정하고, 어느 브랜치가 Production인지는 프로젝트마다 Branch Tracking(Settings → Environments → Production)에서 정한다. Spring으로 치면 같은 jar를 두 서버에 배포하되 각 서버의 `spring.profiles.active`가 자기 프로필만 켜는 것.
- **안전장치는 "값이 없으면 실패"**: 운영 값을 넣기 전에 main을 켜 둬도, 빌드 첫 단계(`apps/app/scripts/check-web-env.mjs`)가 Supabase 주소·키가 없으면 빌드를 멈춘다 — 잘못된 배포 대신 실패한 빌드가 남는다.
- **GitHub Environment 승인**: `.github/workflows/ci.yml`의 `prod-db` job에 `environment: production`을 걸면, 그 Environment의 secrets를 쓰고 **Required reviewers가 승인해야** job이 시작된다. 운영 DB 마이그레이션 앞에 사람 확인 한 번 — Jenkins 파이프라인의 `input` 단계와 같다.
- **로그인 없이 여는 화면**: Expo Router의 `Stack.Protected` 밖에 둔 화면(`share`, `invite/[token]`, `privacy`, `terms` — `src/app/_layout.tsx`)은 로그인 상태와 상관없이 열린다. Spring Security의 `permitAll()` 경로와 같다. 처음 열 때는 이 화면들을 허용 목록으로 보고 그대로 두므로(`initialRouteTarget`, 단 내용 없는 `/share`는 제외) 주소로 바로 들어와도 그대로 보인다.
- **약관 본문은 데이터로**: 문단 배열(`features/legal/legal-docs.ts`)을 공용 화면(`legal-doc-view.tsx`)이 그린다. 운영자·연락처 같은 값은 상수 한 곳에서 바꾼다.

### 서비스명 변경 (보이는 이름 vs 내부 식별자)

- **이름은 두 종류**: 사용자에게 보이는 이름(화면 문구, PWA `manifest.webmanifest`의 `name`·`short_name` = 홈 화면 아이콘 아래 글자, 알림 제목)과 코드·데이터가 붙잡고 있는 식별자(기기 저장 키 `moa.theme`, 서비스 워커 캐시 이름, DB Vault 이름). Spring으로 치면 `spring.application.name`·화면 타이틀은 바꿔도, 패키지명·DB 테이블명·Redis 키 접두어는 데이터 이전 없이 바꾸지 않는 것과 같다.
- **바꾸면 깨지는 것**: 기기 저장 키를 바꾸면 이미 저장된 값을 못 읽는다(화면 모드 초기화, 오프라인 대기열 유실). 서비스 워커 캐시 이름을 바꾸면 앱 셸을 다시 받는다. 그래서 `apps/app/src/lib/theme-pref.ts`의 `moa.theme` 같은 키는 그대로 둔다.
- **밖으로 나가는 이름도 보이는 이름**: Edge Function이 개방형 사이트에서 미리보기를 가져올 때 보내는 User-Agent(`supabase/functions/_shared/open-metadata.ts` `USER_AGENT`)는 상대 사이트 접속 로그에 남는 우리 서비스의 이름표다. RULE-01(크롤러 위장 금지) 때문에 브라우저·다른 봇인 척하지 않고 자기 이름을 밝힌다 — 서비스명이 바뀌면 함께 바꾼다. Spring의 `RestTemplate`에 넣는 고정 `User-Agent` 헤더와 같다.
- **PWA 이름 반영 시점**: 이미 홈 화면에 설치한 PWA의 이름은 브라우저가 manifest를 다시 확인할 때(Android Chrome은 보통 하루 안) 바뀐다. 바로 보려면 지우고 다시 설치.

### 카테고리 끌어 놓기 (PanResponder · Animated)

- **제스처 = 응답자(responder) 시스템**: React Native는 터치(웹은 마우스도)를 "누가 이 손가락을 맡을지" 협상한다. `PanResponder.create`의 `onStartShouldSetPanResponder`가 true면 이 손잡이가 맡고, `onPanResponderMove`로 움직인 거리(`g.dy`)를, `onPanResponderRelease`로 놓은 순간을 받는다. `onPanResponderTerminationRequest: () => false`는 끄는 중에 바깥 스크롤이 손가락을 뺏어 가지 못하게 한다. Spring에 비유하면 이벤트 리스너 체인에서 한 리스너가 이벤트를 "소비"하는 것.
- **움직임은 React 상태가 아니라 Animated 값으로**: 손가락을 따라가는 세로 위치(`dy`)를 상태로 두면 매 픽셀마다 화면 전체를 다시 그린다. `Animated.Value`는 그 값만 바꿔 위치를 옮긴다. 상태(`setState`)는 "가리키는 자리가 바뀔 때"만 — 다른 칸들이 비켜 줄 때.
- **이벤트에서 읽을 최신 값**: PanResponder는 칸마다 한 번 만들어 두므로, 콜백 안에서 쓸 최신 개수·칸 높이는 한 객체에 담아 effect에서 갱신한다(`category-manager.tsx` `useDragReorder`). 그리는 중에 ref를 읽고 쓰면 React Compiler 린트(`react-hooks/refs`)가 막는다.
- **낙관적 표시**: 놓은 순서를 저장 응답 전부터 보여 준다(`pendingIds`). 실패하면 서버가 준 순서로 되돌린다 — React Query의 낙관적 갱신과 같은 생각을 화면 상태로 한 것.

### 스크린샷 크게 보기 (Modal · transform 확대)

- **전체 화면 = `Modal`**: React Native `Modal`은 웹에서 `body` 맨 위에 붙는 겹침 화면이 된다. `onRequestClose`는 Android 뒤로 가기. 키보드(Esc·←→)는 웹에서 `window` 리스너로 따로(`features/shots/components/shot-viewer.tsx`).
- **확대를 스크롤이 아니라 transform으로**: 처음엔 2.5배 큰 이미지를 가로·세로 ScrollView에 넣고 `scrollTo`로 위치를 맞추려 했지만, 웹에서는 그려지기 전에 부른 스크롤이 0에 걸렸다. `transform: [translateX, translateY, scale]`은 **상태 값만으로** 위치가 정해져 타이밍 문제가 없다. CSS로 치면 `overflow: hidden` 상자 안에서 `transform: translate() scale()`로 보여 주는 것.
- **확대 위치 계산**(`shot-viewer-rules.ts` `zoomPanFor`): 가운데 c 기준으로 z배 키우면 점 p는 c + (p − c)·z로 간다. 이 점을 가운데로 데려오려면 (c − p)·z만큼 옮기고, 이미지 가장자리 밖이 보이지 않게 ±(z − 1)·크기/2로 자른다(`clampPan`). 계산은 순수 함수로 빼서 단위 테스트 — Spring에서 도메인 계산을 서비스 밖 유틸로 빼 테스트하는 것과 같다.
- **웹 탭 좌표**: 네이티브 터치 이벤트의 `locationX`(요소 안 좌표)가 웹 클릭에는 없다(NaN). 대신 `pageX`(화면 좌표)에서 보기 영역의 화면 위치(`measureInWindow`)를 뺀다.
- **안쪽 버튼 vs 바깥 끌기 — Capture**: 두 번 탭을 받는 `Pressable`이 먼저 응답자가 되므로, 바깥의 끌기는 `onMoveShouldSetPanResponderCapture`(캡처 단계)로 움직임이 시작될 때 가져온다. DOM 이벤트의 capture/bubble 단계와 같은 개념.
- **React Compiler 규칙과 제스처**: PanResponder 콜백에서 읽을 최신 값은 `useState(() => 객체)`에 담아 effect에서 `Object.assign`으로 갱신한다(카테고리 끌기와 같은 방식). `useState`가 준 객체에 직접 대입(`live.start = …`)하면 `react-hooks/immutability`가 막는다 — 안쪽 객체에 복사(`Object.assign(live.start, pan)`)로 바꿨다.

### 기능 삭제 (컬럼 drop · 함수 시그니처 · 예전 대기 작업)

- **기능을 지울 때도 마이그레이션은 "앞으로만"**: 예전 마이그레이션 파일(`m1`·`m2`·`m6`)은 이미 스테이징·운영에 적용된 이력이라 고치지 않는다. 새 파일 `supabase/migrations/20261208000000_remove_done_record.sql`에서 지운다 — Flyway에서 `V1__`을 고치지 않고 `V9__drop_column`을 추가하는 것과 같다.
- **지우는 순서**: 컬럼을 쓰는 것부터 → 컬럼. 검색 함수(`search`)가 `i.is_done`을 읽으니 함수를 먼저 지우고 다시 만든 뒤, 제약(`items_done_at_consistent`) → 컬럼(`is_done`·`done_at`) 순. SQL 함수 본문은 만들 때 컬럼 참조를 검사하므로 순서가 틀리면 적용 자체가 실패한다.
- **Postgres 함수는 "이름 + 인자 타입 목록"이 정체**: `search(text, uuid, boolean, boolean, int, int)`에서 인자 하나를 빼면 다른 함수다(Java 메서드 오버로딩처럼). `create or replace`로는 인자 목록을 바꿀 수 없어 `drop function` 후 `create`, 그리고 새 시그니처로 `grant execute`를 다시 해야 한다(지우면 권한도 같이 사라짐). 앱은 이름 붙은 인자(`{ q, category_id, has_reminder }`)로 부르므로 옛·새 함수 모두에 맞는다.
- **이미 기기에 쌓인 데이터는 옛 모양**: 오프라인 대기열(IndexedDB)에는 업데이트 전에 만든 작업이 그대로 있다. PostgREST는 없는 컬럼을 보내면 `PGRST204`로 거부하고, 우리 분류(`classify`)는 그걸 "다시 보내도 실패" → drop으로 보내 같은 작업의 제목·메모까지 잃는다. 그래서 보내기 직전에 없어진 필드를 뺀다(`apps/app/src/features/items/item-remote.ts` `withoutRemovedColumns`). Spring으로 치면 메시지 큐에 남은 옛 버전 페이로드를 컨슈머에서 호환 처리하는 것.
- **공유 로컬 DB를 건드리지 않고 마이그레이션 시험**: 다른 작업이 같은 로컬 DB를 쓰는 중이면 컬럼을 지우는 마이그레이션을 바로 적용하기 곤란하다. `begin; <마이그레이션>; <pgTAP 테스트>; rollback;`으로 한 트랜잭션 안에서 적용·검사·되돌림(Postgres는 DDL도 트랜잭션으로 되돌릴 수 있다 — MySQL과 다른 점).

### 공유 노트 스크린샷 (버킷 간 복사 · Storage 정책 헬퍼 · 트리거 순서)

- **Storage 권한도 RLS**: Supabase Storage 파일은 `storage.objects` 표의 행이라, 버킷별 접근은 그 표의 정책으로 정한다. 노트 버킷은 경로 첫 폴더(노트 id)로 멤버인지, 둘째 폴더(항목 id)로 담은 사람인지 본다 — `supabase/migrations/20261209000000_note_item_shots.sql` `note_shot_path_allowed`. Spring Security의 `@PreAuthorize("@noteSecurity.canUpload(#path)")`처럼 판단을 함수 하나로 모은 것.
- **정책 안에서 캐스트 조심**: `(storage.foldername(name))[1]::uuid`를 정책에 바로 쓰면 uuid가 아닌 경로에서 캐스트 오류(500)가 난다. SQL의 `and`는 평가 순서를 보장하지 않아 앞 조건으로 막을 수 없다 → plpgsql 함수에서 정규식으로 먼저 거르고 캐스트.
- **버킷 간 서버 복사**: `storage.from('shots').copy(from, to, { destinationBucket: 'note-shots' })` — 파일이 기기를 거치지 않는다. 원본 읽기 권한과 대상 쓰기 권한(두 정책)을 모두 통과해야 한다 (`features/notes/note-shots.ts`).
- **BEFORE 트리거가 RLS보다 먼저**: insert 때 BEFORE 트리거(경로·장수 검사)가 먼저 돌고, RLS `with check`는 그 뒤. 그래서 권한 없는 요청도 경로가 틀리면 23514(검사 위반)로 먼저 거부된다 — 테스트에서 "권한 거부"를 보려면 경로는 맞게 줘야 한다 (`supabase/tests/018_note_item_shots.test.sql`).
- **행 잠금에는 UPDATE 권한이 필요**: `select … for update/for share`는 그 표의 UPDATE 권한이 있어야 한다. `note_items`는 수정 권한이 없어 잠글 수 없어서, 동시 추가 직렬화는 `pg_advisory_xact_lock`(키 기반 잠금)으로.
- **부수 효과의 순서**: 파일 삭제 정책은 "멤버 누구나"인데, 노트 삭제는 "소유자만"이다. 파일을 먼저 지우고 노트 삭제가 거부되면 파일만 사라진다 → 권한 확인(`is_note_owner`)을 맨 앞에. Spring에서 트랜잭션 밖 부수 효과(파일·메일)를 권한 검사 뒤로 미루는 것과 같다 (`notes-request.ts` `deleteNote`).

---

## 10. 추후 학습 필요

개발·운영에 필요한 순서대로. 익힌 항목은 지우지 말고 `[x]`로 표시.

**기초 (지금 코드 읽기에 바로 필요)**
- [ ] TypeScript 판별 유니언·제네릭·유틸리티 타입(`Pick`, `Omit`, `Partial`, `Extract`) — TS Handbook "Narrowing", "Utility Types"
- [ ] React 훅 규칙과 렌더 주기(`useEffect` 의존 배열, StrictMode 이중 실행) — react.dev "You Might Not Need an Effect"
- [ ] Flexbox 레이아웃(React Native·웹 공통: `flex`, `flexGrow/Shrink/Basis`, 스크롤 영역 만들기) — 화면이 "넘치거나 눌리는" 문제의 대부분. reactnative.dev "Layout with Flexbox"
- [ ] Expo Router 레이아웃·스택·`Protected`·타입 라우트 — docs.expo.dev/router (SDK 58 버전 문서로)
- [ ] Postgres RLS(`using` vs `with check`), `security definer` 함수의 위험 — Supabase "Row Level Security"

**M4~M7에서 필요**
- [ ] Supabase Edge Functions(Deno 런타임, 배포·시크릿) — M4 `fetch_open_metadata` 구현됨(5장). 남은 것: Deno 자체 도구(`deno test`·`deno check`), 함수 시크릿(`supabase secrets set`), 호출 횟수 제한(rate limit)
- [ ] SSRF(서버 측 요청 위조)와 방어 — 사설 IP 차단, 리다이렉트 단계별 검사, DNS 리바인딩 한계 (`supabase/functions/_shared/open-metadata.ts`)
- [ ] HTTP 리다이렉트(301·302·307·308)와 `fetch`의 `redirect: 'manual'`, 문자 인코딩(UTF-8·EUC-KR, `TextDecoder`)
- [ ] Supabase Storage(비공개 버킷, 서명 URL, 정책) — M5-1 구현됨(9장 M5-1), 노트 버킷·버킷 간 복사 구현됨. 남은 것: 고아 파일(행 없이 남은 파일) 정기 정리, 이미지 변환(Storage image transformation, 유료 플랜)·CDN 캐시와 서명 URL의 관계, 사용량·비용 모니터링
- [ ] Web Worker + Tesseract.js(브라우저 OCR) — M5-1 구현됨. 남은 것: 정확도 개선(전처리: 흑백·대비), 모바일 메모리·속도 측정, Worker 메시지 직렬화 비용
- [ ] IndexedDB(트랜잭션·버전 업그레이드·저장 한도와 브라우저의 데이터 삭제 정책) — 오프라인 대기열·스크린샷 보관·공유 이미지 보관함
- [ ] Service Worker fetch 가로채기·Web Share Target Level 2(POST·files)·업데이트 시점(언제 새 sw.js가 제어하나) — `public/sw.js`
- [ ] Postgres `security definer` 함수의 위험과 안전한 작성법(search_path 고정, 범위 최소화, 권한 revoke) — `20261202110000_shot_ocr_trigger_definer.sql`
- [ ] Supabase Auth 관리 API와 DB 역할(`supabase_auth_admin`·`authenticated`·`service_role`) — 계정 삭제(AUTH-04) 구현됨(9장 M9-1). 남은 것: 다른 기기 세션 즉시 무효화(토큰 만료 시간·refresh token 폐기), 삭제 감사 로그를 개인정보 없이 남기는 법
- [ ] 개인정보 삭제 요구와 백업(PITR·일일 백업에 남은 데이터의 보존 기간) — "30일 내 영구 삭제"를 운영에서 지키려면 백업 보존 정책 확인 필요
- [ ] 무중단 스키마 변경(expand-contract: 새 코드가 옛 컬럼 없이도 돌게 먼저 배포 → 그다음 컬럼 삭제) — RECORD-01 삭제는 마이그레이션이 번들보다 먼저 적용돼 옛 번들이 잠깐 실패할 수 있었다(`docs/web-mvp.md` 2-19). 사용자가 늘면 배포 순서를 둘로 나누는 법
- [ ] PostgreSQL 트리거·`for update` 행 잠금·동시성(경합 시 10장 제한) — `20261202000000_m5_shots.sql`
- [ ] Postgres advisory lock(`pg_advisory_xact_lock`)과 행 잠금의 차이, 키 설계(해시 충돌) — `20261203000000_cat02_category_manage.sql` 30개 제한
- [ ] `pg_trgm` 인덱스·`ILIKE` 성능, `EXPLAIN ANALYZE` — M6 검색 구현됨(`20261204000000_m6_search.sql`, 5,000개 75ms). 남은 것: `EXPLAIN (ANALYZE, BUFFERS)`로 실행 계획 읽기, 사용자당 수만 개일 때 trigram·`pg_bigm` 비교
- [ ] React Query 낙관적 갱신·`cancelQueries`·`useInfiniteQuery` — tanstack.com/query "Optimistic Updates", "Infinite Queries"
- [ ] Supabase Realtime(Postgres 변경 구독) — M7 공유 노트 구현됨(`features/notes/notes-realtime.ts`). 남은 것: Broadcast·Presence(누가 보고 있는지·입력 중 표시), 연결 끊김·재연결 시 놓친 변경 다시 받기, 동시 접속 한도·요금

**운영**
- [ ] Service Worker 생명주기(install/activate/업데이트, 캐시 무효화) — 배포 후 "옛 화면" 문제 대응
- [ ] Web Push(VAPID)·iOS PWA 푸시 제약 — M8 구현됨(9장 M8). 남은 것: 푸시 서비스별 응답 코드·속도 제한(429·`Retry-After`), `pushsubscriptionchange`(구독 갱신) 처리, 발송 실패율 관측(PRD 11장)·재시도 정책(W-5), iOS 실기기 동작
- [ ] pg_cron·pg_net·Vault 운영 — 실행 이력(`cron.job_run_details`)·응답(`net._http_response`) 정리 주기, 실패 알림, Vault 비밀값 교체 절차 (`20261206000000_m8_reminders.sql`)
- [ ] 메시지 전달 보장(at-most-once·at-least-once·멱등 키)과 아웃박스 패턴 — 알림 재시도를 설계할 때
- [ ] Vercel Preview/Production 환경변수·도메인·Deployment Protection — 운영 절차는 `docs/deploy-production.md` 4장. 남은 것: DNS(A·CNAME 레코드, apex와 www), 롤백(이전 배포로 Promote), 요금제별 한도
- [ ] Supabase 마이그레이션 운영(`db push`, 롤백 전략, 스테이징→운영), 백업 — CI `prod-db`(GitHub Environment 승인)로 적용. 남은 것: down 마이그레이션 없이 되돌리는 법(앞으로 고치는 마이그레이션), PITR·일일 백업 복구 연습, 큰 테이블 변경 시 잠금
- [ ] 개인정보처리방침·이용약관 작성 기준(개인정보 보호법 필수 기재 사항, 국외 이전 고지, 만 14세 미만) — 초안 `features/legal/legal-docs.ts`, 법률 검토 필요
- [ ] Sentry·PostHog 연동과 개인정보(RULE 준수 범위) — 2026-12-02 웹 MVP에서는 넣지 않기로 결정. 지표는 DB 쿼리로, 필요해지면 다시
- [ ] Playwright E2E(오프라인·서비스 워커 포함) — M2·M3 테스트 공백

**네이티브 출시 (② Android → ③ iOS)**
- [ ] Expo CNG·`expo prebuild`·config plugin 작성법(AndroidManifest intent-filter, iOS 타깃 추가) — docs.expo.dev "Config plugins" (SDK 58)
- [ ] Expo Modules API(Kotlin·Swift로 `modules/*` 작성) — 공유 수신·기기 미리보기·OCR
- [ ] EAS Build·Submit·환경변수·앱 서명(Android keystore, iOS 인증서·프로비저닝) — `docs/build-commands.md` 3~6장
- [ ] Android Intent(`ACTION_SEND`, `singleTask`, `finish()`)와 Activity 생명주기 — SHARE-02/06
- [ ] iOS Share Extension·App Group·Keychain 공유와 확장 메모리 제한 — SHARE-01/05/08, AUTH-03
- [ ] Sign in with Apple(Supabase `signInWithIdToken`) — iOS 심사 필수 조건
- [ ] Expo Notifications(APNs·FCM 토큰, `push_tokens` 테이블)과 배지 — ITEM-05, REM-03
- [ ] Xcode 기초(시뮬레이터 관리 `xcrun simctl`, 서명·Team 설정, 기기 개발자 모드)와 CocoaPods — Mac에서 `expo run:ios`가 실패할 때 원인 파악용
- [ ] iOS ATS(App Transport Security, 평문 HTTP 차단)와 개발 중 예외 — 실기기에서 로컬 Supabase 접속
- [ ] Maestro E2E(네이티브 흐름 자동화)
- [ ] 스토어 심사·정책(개인정보 라벨, Data safety, 계정 삭제 필수, 사진 권한) — M9
