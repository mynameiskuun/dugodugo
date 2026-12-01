# 웹 MVP 범위 조정 (PRD 보완)

| 항목 | 내용 |
| --- | --- |
| 결정일 | 2026-11-26 |
| 목적 | 시장 반응 확인용 MVP를 웹(PWA)으로 먼저 출시 |
| 원칙 | PRD 4장 절대 원칙(RULE-01~08)은 **그대로 유지**. 아래는 웹 플랫폼 제약 때문에 **구현 수단**이 바뀌는 항목만 정리 |

## 1. 요구사항별 웹 대체안

| PRD | 원래 (네이티브) | 웹 MVP | 비고 |
| --- | --- | --- | --- |
| SHARE-01 (iOS Share Extension) | OS 공유 시트 → 확장 | **iPhone: 링크 복사 → 앱에서 붙여넣기.** iOS Safari는 PWA 공유 대상을 지원하지 않음 | iOS 사용자의 "공유 한 번" 경험은 웹에서 불가 |
| SHARE-02 (Android 공유) | `ACTION_SEND` Activity | **PWA Web Share Target** (`manifest.share_target` → `/share`). 설치된 PWA에서만 동작 | 텍스트·링크(GET)는 M3. **이미지 공유(POST multipart, 서비스 워커 처리)는 M5에서 SHOT과 함께** (2026-12-01 결정) |
| SHARE-03/05/06 | 확장 폼, 로컬 알림, `finish()` 복귀 | `/share` 화면에서 바로 입력(S-INPUT). 원래 앱 복귀는 브라우저 동작에 맡김 | |
| SHARE-07 오프라인 | expo-sqlite 대기열 | IndexedDB 대기열 (M2) | |
| NORM-03 단축 링크 해제 | 기기 HTTP 요청 | **해제하지 않는다 — 플랫폼 무관, 받은 주소 그대로 저장** (2026-12-01 결정). 같은 게시물인지는 사용자가 썸네일을 보고 판단한다. 개방형 단축 링크(`naver.me` 등)는 **미리보기 조회 때만** Edge Function이 리다이렉트를 따라가고 저장 주소는 바꾸지 않는다. 폐쇄형(`vm.tiktok.com` 등)은 요청 자체를 하지 않음(RULE-01) | 오픈 이슈 W-1 |
| PREVIEW-02 기기 미리보기 | LPMetadataProvider / OkHttp | **불가(CORS)**. 폐쇄형은 플랫폼 블록 + 사용자 스크린샷만. 200MB 기기 캐시도 웹은 해당 없음(og 이미지는 브라우저 HTTP 캐시) | RULE-01·03 준수를 위해 서버 프록시 금지. 네이티브 자리는 `features/preview/device-preview.ts`(빈 구현) |
| SHOT-02 사진 선택기 | PHPicker / Photo Picker | `<input type="file" accept="image/*" multiple>` | RULE-07 준수 (자동 캡처 없음) |
| SHOT-04 OCR | Vision / ML Kit | **브라우저 OCR (Tesseract.js, kor+eng)**. 웹 워커에서 실행 | 서버 OCR 금지(RULE-05) 유지. 속도·정확도는 네이티브보다 낮음 |
| CLIP-01 클립보드 감지 | 포그라운드 진입 시 자동 감지 | 자동 감지 불가(권한 팝업) → 보관함 상단 **[붙여넣기] 버튼** | |
| ITEM-05 앱 아이콘 배지 | OS 배지 | Badging API(설치된 PWA, 지원 브라우저만) — 미지원 시 생략 | |
| ITEM-08 원본 열기 | 유니버설 링크 | 새 탭으로 열기 (모바일 브라우저가 앱으로 넘겨 줌) | |
| REM-03 서버 푸시 | APNs/FCM | **웹 푸시(VAPID)** + 푸시 구독이 없으면 **이메일** | iPhone은 홈 화면에 설치한 PWA만 웹 푸시 가능 |
| NOTE-02 초대 딥링크 | Deferred deep link | 일반 웹 링크 `/invite/{token}` — 웹에서는 오히려 단순 | |
| AUTH-01 로그인 | 카카오·Apple·Google | **카카오·Google** (Apple은 iOS 앱 착수 시) | Supabase Auth OAuth 리다이렉트 |
| AUTH-03 확장과 토큰 공유 | App Group Keychain | 해당 없음 (같은 출처 localStorage) | |
| SET-03 공유 시트 고정 안내 | OS별 안내 | **PWA 설치 안내** (Android: 설치 배너 / iPhone: 공유 → 홈 화면에 추가) | |

## 2. 웹에서 그대로 구현하는 것
카테고리·상태 필터, 통합 검색, 공유 노트(초대·공동 편집·좋아요·댓글·활동), 가봤어요 기록, 다시 볼 때가 됐어요, 링크·스크린샷 병합 제안, 데이터 내보내기·계정 삭제.

## 2-1. M2 구현 메모 (2026-11-30)

| 항목 | 결정·구현 |
| --- | --- |
| SHARE-07 오프라인 | 저장·수정·삭제는 대기열(`lib/offline-queue`, 웹 IndexedDB / 네이티브 expo-sqlite kv-store)에 먼저 쓰고 화면에 즉시 반영, 연결되면 자동 업로드(작업 추가 직후·온라인 복귀·앱 활성화·백오프 재시도). 생성은 클라이언트 UUID + `on conflict do nothing`이라 재전송해도 중복·덮어쓰기 없음. 같은 항목 작업은 병합(생성+삭제 = 서버 요청 없음). **단, 한 번이라도 보낸 생성(`attempted`)에는 합치지 않는다** — 응답만 끊긴 경우 서버엔 이미 있어 재전송이 무시되므로, 이후 수정·삭제는 별도 요청으로 보낸다. 업로드 직후 서버 목록을 다시 읽을 때까지 반영된 작업을 화면에 유지(깜빡임 방지) |
| 오프라인 실행 | 서비스 워커가 앱 셸을 캐시(빌드 후 `scripts/sw-precache.mjs`가 목록·버전 생성). 로그인 게이트용 프로필과 카테고리는 기기에 캐시해 오프라인 재실행 시에도 저장 화면까지 들어간다. **한계:** 서버 목록은 캐시하지 않아 오프라인 재실행 때는 업로드 대기 항목만 보인다 |
| ITEM-07 삭제 | 하드 삭제(`delete`). `items.deleted_at`은 쓰지 않는다. 공유 노트 복사본은 FK `on delete set null`로 유지. **"스크린샷 파일도 Storage에서 삭제"는 M5(스크린샷 업로드)에서 구현** — SQL로는 `storage.objects`를 지울 수 없으므로(006 테스트) 행 삭제 전에 Storage API로 파일을 먼저 지우고, M5에서 "삭제 후 객체 0개" 통합 테스트를 추가한다. 지금은 스크린샷이 없어 고아 파일이 생기지 않는다 |
| 날짜 표시 | 사용자 시간대(`profiles.timezone`) 기준 YYYY.MM.DD |
| 테스트 공백(의도) | 서비스 워커 오프라인 실행은 자동 테스트 없음 — 수동 확인(2026-11-30: 정적 빌드 + 서버·API 중지 상태에서 재실행 → 저장 → 복구 후 DB 1행). Playwright `context.setOffline` E2E로 대체 예정 |
| CAT-03 칩 개수 | 현재 상태 필터(CAT-04)와 AND로 센다 — 칩을 눌렀을 때 보일 개수와 같게 |
| 실패 처리 | 네트워크·인증·5xx는 재시도, 제약 위반 등은 버리고 홈에 "저장하지 못한 변경 N건" 표시. 오프라인 중 다른 기기에서 카테고리가 삭제됐으면 미분류로 저장 |
| 계정 전환 | 대기열 작업마다 user_id를 두고 현재 로그인 사용자 것만 업로드·표시 |
| 배포 | 루트 `vercel.json`: `/items/:id`, `/items/:id/edit` → 내보낸 `items/[id].html`, `items/[id]/edit.html` rewrite, `sw.js` no-cache, `_expo/static` 장기 캐시. 로컬에서 대체 파일로 직접 진입 시 하이드레이션 정상 확인, **Vercel rewrite 동작은 첫 Preview 배포에서 확인** (`docs/deploy-staging.md` 5장) |

## 2-2. M3 구현 메모 (2026-12-01)

| 항목 | 결정·구현 |
| --- | --- |
| SHARE-02/06 공유 수신 | `/share`가 GET `title`·`text`·`url`을 받아 URL은 `url` → `text` → `title` 순으로 첫 URL, 나머지 문구는 메모 초깃값(500자에서 자름). 받자마자 대기열에 제목 없는(pending) 아이템을 만들고 S-INPUT으로 `replace` — 기록을 남기지 않아 입력 후 뒤로가기로 원래 앱에 돌아간다. URL 없는 텍스트는 링크 없는 아이템 + 메모. 새로고침·이펙트 재실행으로 두 번 저장되지 않게 한 번만 처리 |
| 로그아웃 상태 공유 (AUTH-03 웹 대응) | `/share`는 로그인 가드 밖에 둔다. 로그인 전·프로필 입력 전이면 받은 내용을 기기(`localStorage` `moa.pendingShare`)에 보관하고 "앱에서 로그인해 주세요" 표시. 로그인 후 보관함이 열리면 `/share`로 이어서 저장하고 보관본을 지운다 |
| SHARE-09 중복 확인 | 공유 수신과 링크 붙여넣기(`/items/new`) 모두. 서버 조회(`items.url` = 정규화 URL, RLS로 내 것만) + 기기 목록(업로드 대기 포함, 삭제 대기 제외). 오프라인이면 기기 목록만. [기존 항목 열기]는 서버·기기 후보를 합쳐 가장 최근 항목. 공유 수신의 시트는 바깥을 눌러 닫히지 않는다(둘 중 하나 선택) |
| S-INPUT | `/items/[id]/input?via=` share · gate · card. 부록 B 문구, 폐쇄형 안내. "정보 입력 필요" 카드는 상세 대신 S-INPUT으로 |
| ITEM-03 게이트 | 보관함이 처음 열릴 때(서버 목록·대기열 준비 후) 세션당 한 번 판정, 최근 저장순, 진행 표시 "1/3". "나중에 하기" 상태는 메모리에만 둔다 → 웹은 **페이지를 새로 열 때 = 콜드 스타트**라 다시 표시. 공유를 실제로 저장한 세션(로그인 전 보관본 처리 포함)은 게이트를 띄우지 않는다 — 빈 `/share`나 공유 없는 로그인 안내는 해당 없음 |
| ITEM-05 배지 | Badging API(`navigator.setAppBadge`), 서버 목록을 받은 뒤 pending 개수로 갱신, 0이면 지움, 로그아웃 시 지움. 네이티브는 빈 구현(`lib/app-badge.ts`) |
| SHARE-05 로컬 입력 안내 알림 | 웹 해당 없음(iOS 공유 확장 전용). PRD도 알림을 못 보내면 게이트로 대체 |
| iPhone 붙여넣기 | `/items/new` 링크 칸에 [붙여넣기] 버튼(`navigator.clipboard.readText`, 누를 때만 읽음, 거부·미지원이면 안내). CLIP-01 자동 감지·배너는 M5 |
| 배포 | `vercel.json` rewrite `/items/:id/input`, `sw.js` 동적 경로 매핑 추가 |
| 테스트 | 화면 연결 결정(공유 시작·중복 결과·보관함 진입·S-INPUT 나가기·배지 값·카드 이동)은 순수 함수로 분리해 단위 테스트(`share-flow`, `input-gate`, `pending-badge`, `item-href`). 라우트 컴포넌트 자체(한 번만 처리하는 ref, 실제 이동)는 자동 테스트 없음 → Playwright E2E(M2 공백과 함께) 또는 아래 체크리스트. 실제 앱이 보내는 title·text·url 형태는 실기기 확인 때 `__fixtures__`로 수집 예정 |
| 테스트 공백 | 실기기 공유(Android Chrome PWA 설치 필요, HTTPS)는 스테이징 배포 후 수동 체크리스트로 확인 — 아래. 사진 앱 공유는 M5 |

**M3 실기기 체크리스트 (스테이징, Android Chrome)**
1. 스테이징 주소를 Chrome으로 열고 "앱 설치"(홈 화면에 추가) → 설치된 앱으로 로그인.
2. Instagram·TikTok·YouTube·X에서 각각 게시물 공유 → 공유 시트에 "모아" 노출 → 선택 시 S-INPUT(폐쇄형은 안내 문구)이 바로 열림.
3. 입력 없이 뒤로가기 → 원래 앱으로 복귀, 모아 보관함에 "정보 입력 필요"로 남음, 앱 아이콘 배지 숫자 증가.
4. 같은 게시물 다시 공유 → "이미 저장한 게시물이에요" [그래도 저장] [기존 항목 열기].
5. 모아를 완전히 닫고 다시 열기 → 게이트 S-INPUT "1/N", 완료 시 다음 항목, "나중에 하기" 후 보관함. 다시 닫고 열면 게이트 재표시.
6. 로그아웃 후 공유 → "앱에서 로그인해 주세요" → 로그인 → 방금 공유한 링크가 S-INPUT으로 열림.
7. 비행기 모드에서 공유 → S-INPUT 완료 → 연결 복구 후 업로드(중복 없음).
8. iPhone Safari: 링크 복사 → `+ 링크 추가` → [붙여넣기] → 저장(같은 링크면 중복 안내).

## 2-3. M4 구현 메모 (2026-12-01)

| 항목 | 결정·구현 |
| --- | --- |
| PREVIEW-01 서버 og 조회 | Edge Function `fetch_open_metadata`(`supabase/functions/`). 입력 `{url}` → `{title, image_url, site_name}` 또는 `{skipped:true, reason}`. **og 태그만**(없으면 `<title>`), oEmbed 미사용(RULE-02). 실패해도 예외 없이 빈 값 + `failed`(timeout·network·http·not_html·redirects·login) |
| PREVIEW-03 로그인 페이지 | 최종 페이지가 로그인 화면이면(로그인 전용 호스트 `nid.naver.com`·`accounts.google.com` 등, `login.`·`accounts.` 등으로 시작하는 호스트, `/login`·`/signin` 경로) `failed:login` → 제안·썸네일로 쓰지 않고 블록. 회원 전용 카페 글이 로그인 화면으로 넘어가는 경우 대비 |
| RULE-01 | 폐쇄형 도메인이면 **요청하지 않고** `skipped:closed`. 리다이렉트는 `redirect:'manual'`로 직접 따라가며 **매 단계** 폐쇄형·내부 주소를 다시 검사(개방형 단축 링크 → instagram이면 그 앞에서 멈춤). 앱도 폐쇄형이면 부르지 않는다(이중 방어). 폐쇄형 도메인 목록은 앱 `platform.ts`와 같아야 하며 테스트가 검사 |
| 제한 | 전체 5초(PRD 9장), 최대 리다이렉트 5번, 본문은 `</head>`까지(최대 2MB — YouTube는 og 태그가 약 0.9MB 지점), http(s)·기본 포트·공인 주소만(localhost·사설·링크 로컬·메타데이터 IP·IPv6 리터럴 차단). User-Agent는 위장하지 않음(`MoaLinkPreview/1.0`). charset은 Content-Type → `<meta charset>`(EUC-KR 대응) |
| 호출 권한 | 로그인한 사용자만. **`verify_jwt`만으로는 부족** — 새 API 키 체계에서는 publishable key나 legacy anon JWT로 부른 요청도 게이트웨이를 통과한다 → 함수 안에서 Auth 서버(`/auth/v1/user`)로 사용자 확인, 아니면 401 `UNAUTHORIZED`. 함수 환경변수(`SUPABASE_URL`·`SUPABASE_ANON_KEY`)가 없으면 500 `SERVER_MISCONFIGURED`(401과 구분) |
| 로그 (M4 완료 기준 근거) | 실제로 나간 요청마다 `{"fn","request":<호스트>,"blocked"}` 한 줄(`guardedFetch` 래퍼) + 호출마다 `{"fn","host","outcome"}`. 래퍼는 폐쇄형·내부 주소면 요청하지 않고 `blocked:true`를 남기는 마지막 방어선 → **스테이징 로그에서 폐쇄형 호스트의 `request` 줄이 0건이면 완료 기준 충족**(`blocked:true`가 보이면 버그). 실패 원인은 `console.error`, 오류 메시지 속 주소도 호스트로 바꿔 전체 주소는 남기지 않음 |
| 앱 저장 | 루트 레이아웃이 og 값 없는 개방형 아이템을 최근 저장순으로 5개씩 순서대로 조회 → 결과를 **대기열 update**로 `og_image_url`·`og_title_suggestion`에 저장(업로드 전 새 아이템이면 생성 요청에 합쳐짐). 서버가 답하면 기기(`moa.ogAttempts`)에 기록해 7일간 다시 묻지 않음, 서버가 상대 사이트에 닿지 못한 일시 실패(timeout·network)는 1시간 뒤, 앱이 서버에 닿지 못하면(오프라인·401·5xx) 기록 없이 다음 기회에 |
| 제목 제안 | S-INPUT 제목 칸이 비어 있고 사용자가 건드리지 않았으면 og 제목(60자에서 자름)을 채우고 "링크에서 가져온 제목이에요" 안내. [완료]를 눌러야 제목이 된다(DB `og_title_suggestion`은 제안값, 검색 색인 아님). 늦게 도착해도 칸을 안 건드렸으면 채움, 사용자가 입력·삭제했으면 덮지 않음 |
| PREVIEW-05·03 썸네일 | 카드(64px)·상세(16:9)에 `pickThumbnail` 우선순위(스크린샷 M5 → 기기 미리보기 네이티브 → og 이미지 → 블록). 이미지 실패·10초 초과·폐쇄형·og 없음 → 플랫폼 색 블록 + 플랫폼명. 웹은 `<img referrerPolicy="no-referrer">`(모아 주소를 상대 사이트에 알리지 않고, 리퍼러로 외부 표시를 막는 이미지 서버 대응), 네이티브는 expo-image. 장식용이라 스크린리더에서 숨김 |
| 단축 링크 | 해제하지 않음(위 NORM-03·W-1) |
| 배포 | CI `staging-db` job이 dev push 때 `supabase functions deploy --use-api`(설정은 `config.toml` `[functions.fetch_open_metadata]`). 추가 secrets 없음 |
| 알려진 한계 | 쿠팡 등 서버 요청을 막는 사이트는 `failed:http` → 블록(웹은 기기 미리보기 대체 불가). DNS 이름이 사설 IP로 풀리는 경우(DNS 리바인딩)는 막지 못함. 삭제된 YouTube 영상은 `<title>`이 "- YouTube"라 그대로 제안됨. 호출 횟수 제한(rate limit) 없음 — 로그인 사용자만 호출 가능. 로그인 화면 판별은 주소 패턴 기반(목록에 없는 사이트의 로그인 화면은 못 거름). 로컬에서 Edge Runtime 재시작 직후 YouTube 조회가 `network`로 몇 번 실패한 적 있음(원인 미확인, 일시 실패라 1시간 뒤 재시도) |
| 로컬 개발 | 새 함수를 추가하면 `pnpm db:stop && pnpm db:start`(함수 목록은 시작 때 등록). 함수 코드를 고친 뒤 반영이 안 되면 `docker restart supabase_edge_runtime_moa` |
| 테스트 | 핵심 로직 단위 테스트(가짜 fetch로 "어느 주소에 요청했는지" 단언: 폐쇄형 15종 요청 0건, 이름만 비슷한 개방형은 요청, 리다이렉트 중 폐쇄형·내부 주소, 전체 5초(리다이렉트 포함), 2MB·`</head>`, EUC-KR, SSRF 차단·허용 경계, 로그인 화면, 요청 감시 로그, UA 위장 금지), 실제 응답 fixture(`features/preview/__fixtures__`: YouTube 태그·브런치 head), 채우기 루프 `runBackfill`(실제 대기열 병합으로 결과 단언: 저장·7일/1시간 기록·retry 중단·취소 시 쓰지 않음·예외 격리·폐쇄형 이중 방어), 호출 결과 해석(400/401/5xx/연결 실패), 카드 썸네일 연결·웹 `<img>`, 로컬 Edge Runtime 통합 테스트(401 publishable·legacy anon, 405, 400·2048/2049, 존재하지 않는 도메인 → `failed:network` 응답 형식), pgTAP 010(`items_closed_no_og` 위반을 메시지로 확인·RLS), 썸네일 10초 경계, S-INPUT 제목 제안·우선순위. 외부 사이트 성공 경로는 인터넷 상태에 좌우돼 자동 테스트에서 제외 → 아래 수동 확인. 상세 화면 썸네일 연결·Deno 핸들러 타입 검사(`deno check`)는 자동화 안 됨 |

**M4 수동 확인 (2026-12-01, 로컬)**: YouTube 공유 → S-INPUT 제목 칸에 og 제목(60자) 자동 입력 → [나중에 하기] 후 DB `status=pending`, `og_title_suggestion`·`og_image_url` 저장 확인. 보관함 카드에 YouTube 썸네일, og 없는 YouTube·Instagram은 블록. 상세 16:9 썸네일. 함수 로그: instagram `skipped:closed`, coupang `http`, youtube `ok`. 스테이징 배포 후 같은 확인 + Vercel 도메인에서 썸네일 표시 확인 필요.

## 3. 웹 MVP 오픈 이슈

| # | 내용 | 결정 시점 |
| --- | --- | --- |
| W-1 | **추가 결정(2026-12-01, M4): 단축 링크는 개방형도 해제하지 않는다 — 모든 플랫폼 동일 규칙.** 같은 링크인지는 사용자가 썸네일을 보고 판단. `shortLinkResolution`의 `server`는 저장 주소를 바꾸지 않는다(미리보기 조회 시 리다이렉트 추적만). 이하 이전 기록: 폐쇄형 단축 링크(`vm.tiktok.com`)를 해제하지 못하면 같은 게시물이 다른 URL로 저장돼 SHARE-09 중복 감지가 약해짐. 허용 범위 확인 필요. **M1 구현 현황:** 폐쇄형 단축 링크(`vm/vt.tiktok.com`, `t.co`, `lnkd.in`, `fb.me`)는 원본 유지(`shortLinkResolution = 'device'`), 개방형 단축 링크는 허용 목록(`naver.me`, `link.coupang.com`, `bit.ly`, `han.gl`, `me2.do`)만 서버 해제 대상 — 해제 Edge Function은 M4. **결정(2026-11-30): 현행 유지.** 중복 감지는 정규화 URL 기준의 안내일 뿐 차단이 아니다. 같은 게시물도 URL이 바뀔 수 있으므로(단축 링크, 공유 ID 등) 완전한 중복 제거를 목표로 하지 않고, 저장 여부는 사용자가 판단한다([그래도 저장]). 폐쇄형 단축 링크를 해제하는 추가 장치는 만들지 않는다. | ~~M1~~ 종결 |
| W-2 | 웹 푸시를 못 받는 iPhone 사용자 비율 측정 → 이메일 알림 탭률과 비교 | 베타 |
| W-3 | Tesseract.js 한국어 모델 용량(수 MB) 로딩 UX — 첫 스크린샷 추가 시 지연 로딩 | M5 |
| W-4 | 웹 MVP 지표(PRD 2장) 중 "1인당 저장 출처 수"는 붙여넣기 마찰로 낮게 나올 수 있음 — 해석 시 감안 | 베타 |
