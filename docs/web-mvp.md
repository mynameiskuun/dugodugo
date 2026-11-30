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
| SHARE-02 (Android 공유) | `ACTION_SEND` Activity | **PWA Web Share Target** (`manifest.share_target` → `/share`). 설치된 PWA에서만 동작 | 이미지 공유(POST multipart)는 서비스 워커 처리 필요 → M3에서 |
| SHARE-03/05/06 | 확장 폼, 로컬 알림, `finish()` 복귀 | `/share` 화면에서 바로 입력(S-INPUT). 원래 앱 복귀는 브라우저 동작에 맡김 | |
| SHARE-07 오프라인 | expo-sqlite 대기열 | IndexedDB 대기열 (M2) | |
| NORM-03 단축 링크 해제 | 기기 HTTP 요청 | **브라우저는 CORS로 리다이렉트 추적 불가** → 해제하지 않고 원본 저장, 정규화는 가능한 범위만. 개방형 단축 링크(`youtu.be`, `naver.me` 등)는 Edge Function에서 해제 허용, **폐쇄형(`vm.tiktok.com` 등)은 해제하지 않음**(RULE-01) | 오픈 이슈 W-1 |
| PREVIEW-02 기기 미리보기 | LPMetadataProvider / OkHttp | **불가(CORS)**. 폐쇄형은 플랫폼 블록 + 사용자 스크린샷만 | RULE-01·03 준수를 위해 서버 프록시 금지 |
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

## 3. 웹 MVP 오픈 이슈

| # | 내용 | 결정 시점 |
| --- | --- | --- |
| W-1 | 폐쇄형 단축 링크(`vm.tiktok.com`)를 해제하지 못하면 같은 게시물이 다른 URL로 저장돼 SHARE-09 중복 감지가 약해짐. 허용 범위 확인 필요. **M1 구현 현황:** 폐쇄형 단축 링크(`vm/vt.tiktok.com`, `t.co`, `lnkd.in`, `fb.me`)는 원본 유지(`shortLinkResolution = 'device'`), 개방형 단축 링크는 허용 목록(`naver.me`, `link.coupang.com`, `bit.ly`, `han.gl`, `me2.do`)만 서버 해제 대상 — 해제 Edge Function은 M4. **결정(2026-11-30): 현행 유지.** 중복 감지는 정규화 URL 기준의 안내일 뿐 차단이 아니다. 같은 게시물도 URL이 바뀔 수 있으므로(단축 링크, 공유 ID 등) 완전한 중복 제거를 목표로 하지 않고, 저장 여부는 사용자가 판단한다([그래도 저장]). 폐쇄형 단축 링크를 해제하는 추가 장치는 만들지 않는다. | ~~M1~~ 종결 |
| W-2 | 웹 푸시를 못 받는 iPhone 사용자 비율 측정 → 이메일 알림 탭률과 비교 | 베타 |
| W-3 | Tesseract.js 한국어 모델 용량(수 MB) 로딩 UX — 첫 스크린샷 추가 시 지연 로딩 | M5 |
| W-4 | 웹 MVP 지표(PRD 2장) 중 "1인당 저장 출처 수"는 붙여넣기 마찰로 낮게 나올 수 있음 — 해석 시 감안 | 베타 |
