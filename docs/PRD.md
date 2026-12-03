# PRD: 모아 (가칭) — SNS 저장 게시물 통합 보관·공유 앱

| 항목 | 내용 |
| --- | --- |
| 문서 버전 | v1.0 (개발용) |
| 작성일 | 2026-11-26 |
| 대상 | 개발자, CLI 코딩 에이전트 |
| 범위 | MVP (iOS · Android 앱 + 백엔드) |
| 참고 | 인터랙티브 프로토타입 "모아 앱 MVP" v4 |

> **이 문서를 읽는 방법 (CLI 에이전트용)**
> - 요구사항 ID(`SHARE-01` 등)를 커밋 메시지·이슈·테스트 이름에 그대로 사용한다.
> - 각 요구사항의 **수용 기준(AC)** 이 완료의 정의다. AC를 만족하는 테스트를 함께 작성한다.
> - **4장 "절대 원칙"** 은 어떤 요구사항보다 우선한다. 충돌하면 구현을 멈추고 오픈 이슈에 기록한다.
> - 우선순위: **P0** = MVP 필수, **P1** = MVP 직후(v1), **P2** = 이후. 이 문서의 구현 대상은 P0다.

---

## 1. 개요

### 1.1 한 줄 정의
여러 SNS에서 저장한 게시물을 **공유 한 번으로 한곳에 모으고**, 내가 적은 정보로 **찾고**, **필요한 날 알림**을 받고, **함께 갈 사람과 같이 고르는** 앱.

### 1.2 해결하는 문제
1. 인스타그램·틱톡·유튜브·X·블로그 저장함이 앱마다 따로 있어서, 어디에 저장했는지 찾아다녀야 한다.
2. 저장한 것을 정작 필요한 날(여행 직전, 연말정산 시즌)에는 떠올리지 못한다.
3. 연인·친구와 여행지나 데이트 장소를 정할 때 링크가 카톡방과 DM에 흩어져 결정이 안 된다.

### 1.3 포지셔닝
"모든 SNS 저장을 한곳에"는 경쟁 앱(딸깍 등)과 겹친다. 차별점은 아래 세 가지에 둔다.
- **공유 노트**: 초대한 사람과 같이 모으고 편집한다. 기존 습관(카톡 나에게 보내기, SNS 저장)으로는 해결되지 않는 부분이다.
- **게시물별 알림**: 날짜 기준·반복 기준으로 저장물을 다시 꺼내 준다.
- ~~**가봤어요·해봤어요 기록**: 쓸수록 쌓여서 다른 앱으로 옮기기 어려운 개인 기록이 된다.~~ (2026-12-03 삭제 — 15장 9)

### 1.4 1차 타깃
여행·데이트를 함께 계획하는 20~30대 커플·친구 그룹. 개인 보관함은 모든 사용자의 기본 기능이다.

---

## 2. 목표와 성공 지표

| 목표 | 지표 | MVP 목표치(가설) |
| --- | --- | --- |
| 저장 습관 | 주간 활성 저장자 비율(주 3회 이상 저장) | 가입자의 40% |
| 크로스 플랫폼 | 1인당 저장 출처 수 | 평균 3개 이상 |
| 공유 노트 확산 | 노트 생성자 1명당 초대 수락 수 | 1.5명 이상 |
| 재방문 | D30 리텐션 (노트 사용자 vs 비사용자 비교) | 전체 30%, 노트 사용자가 더 높을 것 |
| 다시 꺼내기 | 알림 설정 아이템 비율 / 알림 탭률 | 15% / 40% |
| 입력 완료 | 제목 없이 저장된 아이템이 24시간 안에 완료되는 비율 | 60% |

**비목표 (MVP에서 하지 않음)**
- AI 요약·자동 분류·자동 태깅
- 폐쇄형 SNS 서버 크롤링, 계정 연동 자동 동기화
- 원본 영상·이미지 다운로드 및 서버 재호스팅
- 공개 피드, 팔로우, 큐레이션 마켓플레이스
- 웹 대시보드, PC 브라우저 확장, 카카오톡 챗봇 (P1 이후)

---

## 3. 릴리스 범위

| 단계 | 포함 |
| --- | --- |
| **MVP (P0)** | 계정, 공유 시트 저장(iOS·Android), URL 정규화, 썸네일 미리보기(기기에서), 제목 직접 입력 흐름, 스크린샷 추가·삭제, 기기 OCR 검색, 카테고리 필터, 통합 검색, 공유 노트(초대·공동 편집·좋아요·댓글·활동), 게시물별 알림, 다시 볼 때가 됐어요, 클립보드 링크 감지, 링크·스크린샷 병합 제안, 데이터 내보내기·계정 삭제 |
| **v1 (P1)** | 노트 후보 투표 → 확정, 코스 보드(일차·순서·지도), 장소 매칭(네이버·카카오 지역 검색 API), 비회원 웹 링크(보기·투표), 노트 활동 푸시 세분화, 원본 생존 체크, 홈 화면 위젯 |
| **v2 (P2)** | 근처 알림(지오펜싱), 연말 결산 카드, 노트 템플릿 복제, Pro 구독, 어필리에이트 링크, 웹 대시보드, 스크린샷 기반 제목 후보 제안(유일하게 검토할 AI 기능) |

---

## 4. 절대 원칙 (모든 요구사항보다 우선)

| ID | 원칙 | 이유 |
| --- | --- | --- |
| RULE-01 | **서버는 폐쇄형 SNS(Instagram, Threads, Facebook, TikTok, X, LinkedIn) 페이지를 요청하지 않는다.** 프록시·헤드리스 브라우저·크롤러 위장 금지. | 데이터센터 IP는 즉시 차단되고, 우회는 약관 위반 |
| RULE-02 | **oEmbed 응답은 화면 표시에만 쓴다.** oEmbed에서 받은 텍스트·메타데이터를 검색 색인, DB 텍스트 필드, 분석에 넣지 않는다. | Instagram oEmbed 약관이 표시 외 용도를 금지 |
| RULE-03 | **링크 미리보기 썸네일은 사용자 기기에서 가져오고 기기에만 저장한다.** 서버 업로드·다른 사용자에게 전송 금지. 공유 노트에서는 각 멤버 기기가 각자 가져온다. | 타인 이미지 재게시에 따른 저작권 리스크 |
| RULE-04 | **AI 요약·분류를 넣지 않는다.** 검색은 사용자가 입력한 텍스트와 사용자가 올린 스크린샷의 OCR 텍스트로만 한다. | 제품 결정 (보류) |
| RULE-05 | **OCR은 기기에서 수행한다**(iOS Vision, Android ML Kit). 서버로 이미지를 보내 OCR하지 않는다. 결과 텍스트만 서버에 저장한다. | 비용·개인정보 |
| RULE-06 | 사용자 스크린샷 이미지 원본은 본인만 접근 가능한 비공개 저장소에 둔다. 공유 노트에 담을 때는 노트 전용 비공개 저장소(`note-shots`)로 **복사**하고 그 노트 멤버만 볼 수 있다 (2026-12-03 변경, 15장 4). | 개인정보 |
| RULE-07 | 다른 앱의 화면을 자동 캡처하지 않는다(MediaProjection, 접근성 API 금지). 사진 접근은 시스템 사진 선택기로만 한다. | OS·스토어 정책 |
| RULE-08 | iOS 공유 확장에서 본 앱을 여는 비공개 우회(responder chain, openURL 해킹)를 쓰지 않는다. | 애플 미지원, iOS 18+에서 동작 안 함, 심사 리스크 |

**플랫폼 분류표**

| 플랫폼 | 분류 | 서버 메타데이터 수집 | 표시 |
| --- | --- | --- | --- |
| YouTube | 개방형 | 허용 (oEmbed·og 태그로 제목·채널·썸네일 URL) | 썸네일 + 제목 |
| 네이버 블로그, 티스토리, 브런치, 뉴스, 일반 웹 | 개방형 | 허용 (og 태그) | og 이미지 + 제목 |
| 쿠팡, 네이버 쇼핑, 무신사 등 쇼핑몰 | 개방형 | 허용 (og 태그). 차단 시 기기 미리보기로 대체 | 동일 |
| Instagram, Threads, Facebook | 폐쇄형 | 금지 | 기기 미리보기 → 실패 시 플랫폼 블록 |
| TikTok, X, LinkedIn | 폐쇄형 | 금지 | 동일 |
| 그 외 미확인 도메인 | 개방형 기본 | 허용, 실패 시 기기 미리보기 | 동일 |

> 개방형 메타데이터로 받은 제목은 **입력 칸의 초깃값**으로만 쓴다. 사용자가 저장해야 아이템의 `title`이 된다.

---

## 5. 기술 스택 (권장안, 변경 가능)

| 영역 | 권장 | 비고 |
| --- | --- | --- |
| 앱 | React Native + Expo (Dev Client, prebuild) + TypeScript | 공유 확장·OCR·미리보기는 네이티브 모듈로 작성 |
| iOS 네이티브 | Swift: Share Extension, LinkPresentation(`LPMetadataProvider`), Vision(`VNRecognizeTextRequest`, 한국어), PHPicker(`.screenshots` 필터) | App Group으로 본 앱과 데이터·토큰 공유 |
| Android 네이티브 | Kotlin: `ACTION_SEND`/`ACTION_SEND_MULTIPLE` 수신 Activity, ML Kit Text Recognition(Korean), Photo Picker, OkHttp로 기기 og 태그 조회 | |
| 백엔드 | Supabase (Postgres, Auth, Storage, Realtime, Edge Functions, pg_cron) | 백엔드를 직접 만들 경우 NestJS + Postgres로 대체 가능. 스키마·API 계약은 동일 |
| 검색 | Postgres `pg_trgm` + `ILIKE` (MVP), 한국어 2글자 검색 품질이 부족하면 `pg_bigm` | |
| 푸시 | Expo Notifications → APNs/FCM | 서버 발송 |
| 로컬 상태 | Zustand + React Query, 오프라인 큐는 SQLite(expo-sqlite) | |
| 분석 | PostHog 또는 Amplitude | 이벤트는 13장 |

---

## 6. 정보 구조와 화면

### 6.1 탭 구조
`보관함` · `검색` · `공유 노트` · `알림` (하단 탭 4개)

### 6.2 화면 목록

| 화면 ID | 화면 | 진입 |
| --- | --- | --- |
| S-ONB | 온보딩 (로그인, 공유 시트 고정 안내, 알림 권한 설명) | 첫 실행 |
| S-EXT | 공유 확장 저장 화면 (iOS) | OS 공유 시트 → 모아 |
| S-INPUT | 정보 입력 화면 (Android 공유 수신, 제목 없는 아이템 마무리) | Android 공유, 알림 탭, 앱 실행 게이트, 카드 탭 |
| S-HOME | 보관함 홈 | 탭 |
| S-DETAIL | 아이템 상세 | 카드 탭, 알림 탭 |
| S-EDIT | 아이템 정보 수정 | 상세 |
| S-REM | 알림 설정 (상세 안 인라인 또는 시트) | 상세 |
| S-SEARCH | 검색 | 탭 |
| S-NOTES | 공유 노트 목록 | 탭 |
| S-NOTE | 공유 노트 상세 | 목록, 초대 링크, 푸시 |
| S-ALERTS | 알림 탭 (예정·받은 알림) | 탭 |
| S-PICK | 시스템 사진 선택기 (스크린샷 필터) | 입력·상세의 + 버튼 |
| S-SET | 설정 (카테고리 관리, 알림, 내보내기, 계정 삭제) | 보관함 우상단 |

### 6.3 핵심 흐름

**iOS 저장**
```
SNS 공유 → OS 공유 시트 → [S-EXT] 미리보기·제목·카테고리·메모·저장 위치 → 저장 → 확장 닫힘
  ├ 제목 있음: 완료 (백그라운드 처리)
  └ 제목 없음: 로컬 알림 "제목을 붙여 주세요" → 탭 → [S-INPUT]
                  또는 다음 앱 실행 시 [S-INPUT] 먼저 표시 (게이트)
```

**Android 저장**
```
SNS 공유 → OS 공유 시트 → 모아 → [S-INPUT] (아이템 생성됨, 제목 입력) → 완료 → finish() → 원래 SNS 앱으로 복귀
```

---

## 7. 기능 요구사항

### 7.1 계정 (AUTH)

| ID | 요구사항 | P | 수용 기준 |
| --- | --- | --- | --- |
| AUTH-01 | 카카오, Apple, Google 로그인 | P0 | 세 방식 모두 로그인·로그아웃 가능. iOS는 Apple 로그인 필수 제공 |
| AUTH-02 | 프로필: 표시 이름(2~12자), 아바타 색 | P0 | 공유 노트 멤버 목록·활동에 표시 이름이 나온다 |
| AUTH-03 | 공유 확장·Android 공유 Activity에서 로그인 상태 공유 | P0 | iOS는 App Group Keychain으로 토큰 공유. 로그아웃 상태에서 공유하면 "앱에서 로그인해 주세요" 표시 후 링크를 로컬 대기열에 보관, 로그인 직후 업로드 |
| AUTH-04 | 계정 삭제 | P0 | 설정에서 삭제 시 30일 내 모든 데이터 영구 삭제. 소유한 공유 노트는 다른 멤버 중 가장 먼저 참여한 사람에게 소유권 이전, 멤버가 없으면 삭제 |

### 7.2 수집: 공유 시트 (SHARE)

| ID | 요구사항 | P | 수용 기준 |
| --- | --- | --- | --- |
| SHARE-01 | iOS Share Extension: URL, 텍스트(URL 포함), 이미지 1~10장 수신 | P0 | Instagram·TikTok·YouTube·X·Safari·사진 앱에서 공유 시트에 "모아" 노출 및 수신 |
| SHARE-02 | Android 공유 수신: `text/plain`, `image/*`, `SEND_MULTIPLE` | P0 | 동일 앱들에서 수신. `EXTRA_TEXT`의 URL과 이미지가 함께 오면(Android 스크린샷+링크 공유) 둘 다 하나의 아이템으로 저장 |
| SHARE-03 | S-EXT 폼: 미리보기, 제목(필수 표시·비워도 저장 가능), 카테고리 칩, 메모, 저장 위치(내 보관함 / 공유 노트 목록) | P0 | 저장 버튼 탭부터 확장 닫힘까지 1초 이내 (네트워크 대기 없이 로컬 대기열에 먼저 쓰기) |
| SHARE-04 | 저장 위치가 공유 노트면 제목 필수 | P0 | 제목 비우고 노트 선택 후 저장 시 "공유 노트에 담으려면 제목을 입력해 주세요" 표시, 저장 안 됨 |
| SHARE-05 | iOS: 제목 없이 저장하면 1초 후 로컬 알림 발송 | P0 | 알림 본문 "방금 저장한 게시물에 제목을 붙여 주세요". 탭 시 해당 아이템의 S-INPUT. 알림 권한이 없으면 발송 생략 (게이트로 대체) |
| SHARE-06 | Android: 공유 수신 즉시 아이템 생성 후 S-INPUT 표시, 완료·뒤로가기 시 `finish()`로 원래 앱 복귀 | P0 | 완료 후 원래 SNS 화면으로 돌아간다. 입력 없이 뒤로가면 제목 없는 아이템으로 남는다 |
| SHARE-07 | 오프라인 저장 | P0 | 네트워크 없이 저장 가능. 연결 복구 시 자동 업로드, 중복 생성 없음 (클라이언트 생성 UUID로 멱등 처리) |
| SHARE-08 | 공유 확장 메모리 안전 | P0 | 확장 안에서 OCR·대용량 이미지 처리 금지. 이미지는 App Group 컨테이너에 원본 파일만 복사하고 본 앱 실행 시 처리 |
| SHARE-09 | 이미 저장한 URL 재공유 | P0 | 정규화 URL이 같은 아이템이 있으면 "이미 저장한 게시물이에요" + [그래도 저장] [기존 항목 열기] |

### 7.3 URL 정규화 (NORM)

| ID | 요구사항 | P | 수용 기준 |
| --- | --- | --- | --- |
| NORM-01 | 공유 텍스트에서 첫 번째 http(s) URL 추출 | P0 | "5분 완성 라떼 #홈카페 https://vm.tiktok.com/x/" → URL만 추출, 앞 문구는 메모 초깃값으로 제안 |
| NORM-02 | 플랫폼별 정규화 (아래 표) | P0 | 표의 모든 예시에 대한 단위 테스트 통과 |
| NORM-03 | 단축 링크 해제 | P0 | `vm.tiktok.com`, `youtu.be`, `naver.me`, `link.coupang.com` 등은 **기기에서** HEAD/GET 리다이렉트를 따라가 최종 URL 확보 (RULE-01: 서버 요청 금지 대상 포함). 실패 시 원본 URL 유지 |
| NORM-04 | 플랫폼 판별 | P0 | 4장 분류표대로 `platform`, `is_closed` 결정 |

**정규화 규칙**

| 플랫폼 | 입력 예 | 정규화 결과 |
| --- | --- | --- |
| Instagram | `https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2` | `https://www.instagram.com/reel/C9xR2mKp7Ab/` (query 전부 제거, `/p/` `/reel/` `/tv/` 유지) |
| TikTok | `https://vm.tiktok.com/ZSq8Lm2Ab/` | 리다이렉트 해제 후 `https://www.tiktok.com/@{user}/video/{id}` (query 제거) |
| YouTube | `https://youtu.be/Qm4dT7sLk2E?si=Xb81` | `https://www.youtube.com/watch?v=Qm4dT7sLk2E` (`t` 파라미터만 유지), shorts는 `/shorts/{id}` 유지 |
| X | `https://x.com/user/status/185993?s=46` | `https://x.com/user/status/185993` (twitter.com → x.com 통일) |
| Threads | `https://www.threads.net/@u/post/C1a?xmt=..` | `https://www.threads.com/@u/post/C1a` |
| 네이버 블로그 | `https://m.blog.naver.com/id/2236` | `https://blog.naver.com/id/2236` |
| 공통 | `utm_*`, `fbclid`, `gclid`, `igsh`, `si`, `s`, `ref` | 제거. 프래그먼트 제거. 호스트 소문자화 |

### 7.4 미리보기 (PREVIEW)

| ID | 요구사항 | P | 수용 기준 |
| --- | --- | --- | --- |
| PREVIEW-01 | 개방형: 서버 Edge Function이 og:title, og:image, og:site_name 조회 | P0 | 5초 타임아웃. 결과 `title_suggestion`은 입력 초깃값으로만 사용. 썸네일 URL은 서버 저장 허용(개방형 한정) |
| PREVIEW-02 | 폐쇄형 및 개방형 실패 시: 기기에서 미리보기 조회 (iOS `LPMetadataProvider`, Android OkHttp + og 파싱) | P0 | 결과 이미지는 기기 캐시(최대 200MB, LRU)에만 저장. 서버 전송 코드가 없어야 한다 (코드 리뷰 체크 항목) |
| PREVIEW-03 | 실패 대체 화면: 플랫폼 색 블록 + 플랫폼명 | P0 | 미리보기 실패·로그인 페이지 응답·10초 초과 시 블록 표시. 앱 크래시 없음 |
| PREVIEW-04 | 상세 화면에서 공식 임베드(oEmbed HTML) 표시 | P1 | WebView로 표시만. 응답 텍스트는 DB 저장 금지 (RULE-02) |
| PREVIEW-05 | 카드 썸네일 우선순위 | P0 | ① 첫 번째 스크린샷 ② 기기 미리보기 이미지 ③ 서버 og 이미지(개방형) ④ 플랫폼 블록 |

### 7.5 아이템 입력·편집 (ITEM)

| ID | 요구사항 | P | 수용 기준 |
| --- | --- | --- | --- |
| ITEM-01 | 필드: 제목(필수, 1~60자), 카테고리(선택 1개), 메모(0~500자), 저장 위치 | P0 | 제목 공백만 입력 시 미입력으로 처리 |
| ITEM-02 | 제목 없는 아이템 = `pending` 상태 | P0 | 목록에서 "정보 입력 필요" 배지, 탭하면 S-INPUT. 검색 결과에서 제외 |
| ITEM-03 | 앱 실행 게이트 | P0 | 앱을 열 때 pending 아이템이 있으면 S-INPUT을 먼저 표시, 완료하면 다음 pending으로 이동(진행 표시 "1/3"). "나중에 하기"를 누르면 이번 앱 세션 동안 게이트 해제. 다음 콜드 스타트 때 다시 표시 |
| ITEM-04 | 홈 상단 배너 "제목을 입력해야 검색되는 항목이 N개 있어요" | P0 | N>0일 때만 표시 |
| ITEM-05 | 앱 아이콘 배지 = pending 개수 | P0 | 개수 변경 시 즉시 갱신 |
| ITEM-06 | 상세에서 제목·카테고리·메모 수정 | P0 | 저장 시 검색 색인 즉시 갱신 |
| ITEM-07 | 아이템 삭제 | P0 | 확인 시트 후 삭제. 스크린샷 파일도 Storage에서 삭제. 공유 노트에 담긴 복사본은 유지 |
| ITEM-08 | 원본 열기 | P0 | 플랫폼 앱이 설치돼 있으면 앱으로(유니버설 링크), 아니면 브라우저 |
| ITEM-09 | 제목 입력 시 제안 | P1 | 같은 작성자 계정으로 이전에 저장한 아이템의 카테고리를 기본 선택 (규칙 기반) |

### 7.6 스크린샷 (SHOT)

| ID | 요구사항 | P | 수용 기준 |
| --- | --- | --- | --- |
| SHOT-01 | 아이템당 스크린샷 0~10장, 언제든 추가·삭제 | P0 | 입력 화면과 상세 화면 모두에서 + 추가, × 삭제. 삭제는 즉시 반영, 실행 취소 토스트 5초 |
| SHOT-02 | 추가는 시스템 사진 선택기 사용 (iOS PHPicker `.screenshots` 필터 기본, "전체 사진" 전환 가능 / Android Photo Picker) | P0 | 사진 라이브러리 전체 접근 권한을 요청하지 않는다 |
| SHOT-03 | 업로드: 긴 변 1600px, JPEG 80%로 리사이즈 후 비공개 버킷 | P0 | 서명 URL(1시간)로만 표시. 본인 외 접근 시 403 |
| SHOT-04 | 기기 OCR → `ocr_text` 저장 | P0 | 한국어·영어 인식. 이미지 추가·삭제마다 해당 아이템 `ocr_text` 재계산. OCR 실패해도 저장은 성공 |
| SHOT-05 | 스크린샷만 공유한 경우 아이템 생성 (`link`=null) | P0 | 링크 없는 스크린샷 아이템도 제목 필수 규칙 동일 |
| SHOT-06 | 원본 삭제 대비 안내 | P0 | 폐쇄형 아이템 입력 화면에 "원본이 삭제돼도 볼 수 있도록 보관용으로 붙여 두세요" 표시 |

### 7.7 클립보드·병합 (CLIP)

| ID | 요구사항 | P | 수용 기준 |
| --- | --- | --- | --- |
| CLIP-01 | 앱 포그라운드 진입 시 클립보드 URL 감지 | P0 | iOS는 `UIPasteboard.detectPatterns(.probableWebURL)`로 붙여넣기 허용 팝업 없이 존재만 확인하고, 사용자가 배너의 [저장]을 누를 때 실제로 읽는다. 같은 클립보드 내용에 배너는 1회만 |
| CLIP-02 | 배너 "복사한 링크를 저장할까요?" [저장] [닫기] | P0 | 저장 시 SHARE와 동일 처리 후 제목 없으면 S-INPUT |
| CLIP-03 | 병합 제안 | P0 | 링크만 있는 아이템과 스크린샷만 있는 아이템이 5분 이내에 각각 저장됐으면 홈에 "같은 게시물인가요?" [하나로 합치기] [아니요]. 합치면 스크린샷·메모·카테고리를 링크 아이템으로 옮기고 스크린샷 아이템 삭제. [아니요]는 그 쌍에 대해 다시 묻지 않음 |
| CLIP-04 | 스크린샷 아이템에 링크 연결 | P0 | 상세에서 클립보드에 URL이 있으면 [이 링크 연결] 버튼 |

### 7.8 카테고리·상태 (CAT)

| ID | 요구사항 | P | 수용 기준 |
| --- | --- | --- | --- |
| CAT-01 | 기본 카테고리: 여행, 데이트, 맛집, 커리어, 경제, 취미, 기타 | P0 | 가입 시 사용자별로 생성 |
| CAT-02 | 카테고리 추가·이름 변경·순서 변경·삭제 | P0 | 이름 1~10자, 중복 불가, 최대 30개. 삭제 시 해당 아이템은 미분류로 |
| CAT-03 | 홈 카테고리 칩 필터 (전체 + 각 카테고리, 개수 표시) | P0 | 칩 선택 시 목록 즉시 필터, 선택 상태 앱 재실행 후에도 유지 |
| ~~CAT-04~~ | ~~상태 필터: 전체 / 할 일 / 가봤어요·해봤어요~~ | 삭제 | 2026-12-03 RECORD-01과 함께 삭제 (15장 9) |
| CAT-05 | 정렬: 최근 저장순(기본), 오래된순, 알림 임박순 | P1 | |

### 7.9 기록 (RECORD)

| ID | 요구사항 | P | 수용 기준 |
| --- | --- | --- | --- |
| ~~RECORD-01~~ | ~~완료 토글 (가봤어요·해봤어요)~~ | 삭제 | 2026-12-03 사용자 결정으로 기능 전체 삭제 — 버튼·카드 표시·상태 필터·검색 '완료만'·DB 컬럼(`is_done`·`done_at`). 15장 9 |
| ~~RECORD-02~~ | ~~완료 시 한 줄 후기·별점(1~5)·내 사진~~ | 삭제 | RECORD-01과 함께 삭제 |

### 7.10 다시 보기 (RESURF)

| ID | 요구사항 | P | 수용 기준 |
| --- | --- | --- | --- |
| RESURF-01 | 홈 상단 "다시 볼 때가 됐어요" 가로 카드 | P0 | 조건: pending 아님, `last_viewed_at`이 21일 이상 전. 최대 3개, 오래 안 본 순. 카테고리 "전체"일 때만 표시 (미완료 조건·상태 필터는 2026-12-03 RECORD-01과 함께 삭제) |
| RESURF-02 | 상세를 열면 `last_viewed_at` 갱신 | P0 | 갱신 후 다시 보기 목록에서 빠진다 |
| RESURF-03 | 홈 "다가오는 알림" 섹션 | P0 | 14일 이내 예정 알림 최대 2개 |

### 7.11 검색 (SEARCH)

| ID | 요구사항 | P | 수용 기준 |
| --- | --- | --- | --- |
| SEARCH-01 | 검색 대상: 내 아이템의 제목·카테고리명·메모·`ocr_text`, 내가 멤버인 공유 노트의 노트 제목·노트 메모·항목 제목·댓글 | P0 | 대소문자 무시, 부분 일치. 1글자 이상부터 검색 |
| SEARCH-02 | 결과에 일치 필드 표시 ("메모에서 일치", "공유 노트 · 제주 3박 4일") | P0 | 여러 필드 일치 시 우선순위: 제목 > 카테고리 > 메모 > OCR |
| SEARCH-03 | 필터: 카테고리, 알림 있음 | P0 | 알림 필터를 켜면 공유 노트 결과는 제외 ('완료만'은 2026-12-03 RECORD-01과 함께 삭제) |
| SEARCH-04 | 성능 | P0 | 아이템 5,000개 기준 응답 300ms 이내 (서버), 입력 디바운스 250ms |
| SEARCH-05 | 최근 검색어 10개 | P1 | |

### 7.12 공유 노트 (NOTE)

| ID | 요구사항 | P | 수용 기준 |
| --- | --- | --- | --- |
| NOTE-01 | 노트 생성: 이름(1~30자). 생성자 = 소유자 | P0 | 노트 목록 맨 위에 추가, 바로 상세로 이동 |
| NOTE-02 | 초대: 소유자가 초대 링크 생성 → 카카오톡·문자·링크 복사로 전송 | P0 | 링크 유효기간 7일, 재생성 시 이전 링크 무효. 링크를 연 사용자가 로그인하면 멤버로 추가. 미설치 시 스토어 → 설치 후 딥링크 복원 (Deferred deep link) |
| NOTE-03 | 권한 | P0 | 아래 권한표대로 서버(RLS)에서 강제. 클라이언트 숨김만으로 처리 금지 |
| NOTE-04 | 노트 메모 공동 편집 | P0 | 마지막 저장이 이김(last-write-wins). 저장 시 "수정한 사람 · 시각" 표시. 다른 멤버가 편집 중 저장하면 충돌 토스트 "지수님이 방금 수정했어요" + 최신 내용 불러오기 |
| NOTE-05 | 항목 추가 3경로: (1) 공유 시트 저장 위치로 노트 선택 (2) 보관함 아이템 상세의 "공유 노트에 담기" (3) 노트 안 "직접 추가"(제목 필수, 링크·스크린샷 선택) | P0 | 담긴 항목은 원본 아이템의 **복사본**(제목·카테고리·링크·플랫폼·스크린샷(올라간 장, 최대 10장), `source_item_id` 보관). 메모는 복사하지 않음 (스크린샷 복사는 2026-12-03 변경, 15장 4). 노트 항목은 링크와 스크린샷을 한 카드로 보여 준다(첫 스크린샷 → 플랫폼 블록). 같은 원본을 같은 노트에 두 번 담으면 "이미 담긴 항목이에요" |
| NOTE-06 | 항목 좋아요(멤버당 1회 토글), 댓글(1~300자) | P0 | 실시간 반영 (Realtime 구독, 2초 이내) |
| NOTE-07 | 항목 빼기 | P0 | 모든 멤버 가능. 활동 기록에 남음 |
| NOTE-08 | 활동 기록 | P0 | 이벤트: 노트 생성, 초대, 참여, 나가기, 메모 수정, 항목 추가·빼기, 좋아요, 댓글. 최신순, 노트 상세에 최근 20개 |
| NOTE-09 | 노트 목록 카드 | P0 | 이름, 멤버 아바타, 멤버 수, 항목 수, 마지막 활동 한 줄 |
| NOTE-10 | 활동 푸시 | P0 | 다른 멤버의 항목 추가·댓글 시 푸시. 같은 노트 푸시는 10분 단위로 묶음 ("지수님 외 1명이 3개 활동"). 노트별 알림 끄기 |
| NOTE-11 | 나가기(멤버), 멤버 내보내기·노트 삭제(소유자) | P0 | 소유자는 나가기 전에 소유권 이전 필요 |
| NOTE-12 | 노트당 멤버 최대 20명, 항목 최대 300개 | P0 | 초과 시 안내 |
| NOTE-13 | 투표 → 확정, 코스 보드 | P1 | 별도 PRD |

**공유 노트 권한표**

| 동작 | 소유자 | 멤버 |
| --- | --- | --- |
| 노트·항목·댓글·활동 보기 | O | O |
| 노트 메모 수정 | O | O |
| 항목 추가·빼기 | O | O |
| 좋아요·댓글 작성 | O | O |
| 본인 댓글 삭제 | O | O |
| 타인 댓글 삭제 | O | X |
| 노트 이름 변경 | O | X |
| 초대 링크 생성 | O | X (P1에서 옵션화 검토) |
| 멤버 내보내기, 소유권 이전, 노트 삭제 | O | X |
| 나가기 | 소유권 이전 후 | O |

### 7.13 게시물별 알림 (REM)

| ID | 요구사항 | P | 수용 기준 |
| --- | --- | --- | --- |
| REM-01 | 아이템당 알림 1개, 두 방식 중 택1 | P0 | **날짜 기준**: 날짜(오늘 이후) + 시점(당일·1일 전·3일 전·1주 전). 발송 시각 = (날짜 − 시점) 09:00 사용자 시간대. **반복**: 매주·2주마다·매달. 첫 발송 = 설정일 + 주기 09:00 |
| REM-02 | 과거 시각 방지 | P0 | 계산된 발송 시각이 현재 이전이면 저장 불가, "알림 시각이 이미 지났어요" |
| REM-03 | 서버 스케줄 발송 | P0 | `reminders.next_fire_at`을 pg_cron(1분 주기)이 조회해 푸시 발송. 날짜 기준은 발송 후 `fired=true`, 반복은 `next_fire_at += 주기`. 로컬 알림을 쓰지 않는다 (iOS 대기 로컬 알림 64개 제한, 다기기 동기화) |
| REM-04 | 중복·유실 방지 | P0 | 발송 레코드에 `(reminder_id, fire_at)` 유니크. 서버가 멈췄다 복구돼도 지난 알림은 1회만 발송, 반복은 다음 미래 시각으로 점프 |
| REM-05 | 알림 탭 → 해당 아이템 상세 | P0 | 앱 종료 상태에서도 동작 |
| REM-06 | 알림 탭(S-ALERTS): 예정된 알림(발송 시각순), 받은 알림(최근 50개) | P0 | |
| REM-07 | 상세에서 알림 변경·끄기 | P0 | |
| REM-08 | 하단 탭 배지 = 7일 이내 예정 알림 수 | P0 | |
| REM-09 | 알림 권한 거부 시 | P0 | 설정 시 "알림이 꺼져 있어요" + [설정 열기]. 알림 레코드는 저장하고 알림 탭에는 표시 |
| REM-10 | 공유 노트 항목 알림 | P1 | |

### 7.14 설정·데이터 (SET)

| ID | 요구사항 | P | 수용 기준 |
| --- | --- | --- | --- |
| SET-01 | 내보내기 | P0 | 내 아이템·카테고리·알림을 JSON·CSV로 생성, 이메일 또는 공유 시트로 전달 |
| SET-02 | 알림 설정: 게시물 알림 / 노트 활동 / 입력 안내 개별 토글 | P0 | |
| SET-03 | 온보딩에서 공유 시트 즐겨찾기 고정 안내 (iOS: 공유 시트 → 더보기 → 편집, Android: 길게 눌러 고정) | P0 | 이미지 3장 이내, 건너뛰기 가능 |
| SET-04 | 알림 권한 요청은 첫 저장 직후 설명 화면을 거쳐 요청 | P0 | 앱 첫 실행 즉시 요청 금지 |

---

## 8. 데이터 모델 (Postgres)

> 모든 테이블 `id uuid pk default gen_random_uuid()`, `created_at`, `updated_at timestamptz`. 클라이언트가 생성한 UUID 허용(오프라인 멱등).

```sql
profiles (
  id uuid pk references auth.users,
  display_name text not null check (char_length(display_name) between 2 and 12),
  avatar_color text not null,
  timezone text not null default 'Asia/Seoul'
)

categories (
  id uuid pk, user_id uuid not null references profiles,
  name text not null check (char_length(name) between 1 and 10),
  sort_order int not null,
  unique (user_id, name)
)

items (
  id uuid pk, user_id uuid not null references profiles,
  url text,                       -- 정규화 URL, null이면 스크린샷 전용
  url_raw text,                   -- 공유받은 원문
  platform text,                  -- instagram|tiktok|youtube|x|threads|facebook|naver_blog|web|...
  is_closed boolean not null default false,
  title text check (title is null or char_length(title) between 1 and 60),
  category_id uuid references categories on delete set null,
  memo text check (char_length(memo) <= 500),
  ocr_text text,                  -- 사용자 스크린샷의 기기 OCR 결과만
  og_title_suggestion text,       -- 개방형 서버 메타데이터. 검색 색인 제외
  og_image_url text,              -- 개방형만
  -- is_done·done_at: 2026-12-03 RECORD-01 삭제와 함께 제거 (마이그레이션 20261208000000)
  last_viewed_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','ready')),  -- title 유무로 트리거가 갱신
  deleted_at timestamptz
)
-- index: (user_id, created_at desc), (user_id, category_id), gin(title gin_trgm_ops), gin(memo gin_trgm_ops), gin(ocr_text gin_trgm_ops)
-- index: (user_id, url) — unique 아님. SHARE-09 중복 확인은 앱에서 조회 후 [그래도 저장] 시 별도 아이템 생성

item_shots (
  id uuid pk, item_id uuid not null references items on delete cascade,
  storage_path text not null, sort_order int not null,
  ocr_text text                   -- 장별 결과, items.ocr_text는 합본
)

dismissed_merges (user_id uuid, link_item_id uuid, shot_item_id uuid, primary key (user_id, link_item_id, shot_item_id))

reminders (
  id uuid pk, item_id uuid not null unique references items on delete cascade,
  user_id uuid not null references profiles,
  type text not null check (type in ('date','repeat')),
  target_date date,               -- type=date
  lead_days int check (lead_days in (0,1,3,7)),
  every_days int check (every_days in (7,14,30)),   -- type=repeat
  next_fire_at timestamptz not null,
  fired boolean not null default false,
  enabled boolean not null default true
)
-- index: (next_fire_at) where enabled and not fired

reminder_deliveries (
  id uuid pk, reminder_id uuid references reminders on delete cascade,
  user_id uuid, item_id uuid, fire_at timestamptz not null, reason text, sent_at timestamptz,
  unique (reminder_id, fire_at)
)

notes (
  id uuid pk, owner_id uuid not null references profiles,
  title text not null check (char_length(title) between 1 and 30),
  memo text default '', memo_updated_by uuid references profiles, memo_updated_at timestamptz,
  deleted_at timestamptz
)

note_members (
  note_id uuid references notes on delete cascade, user_id uuid references profiles,
  role text not null check (role in ('owner','member')),
  joined_at timestamptz default now(), push_enabled boolean default true,
  primary key (note_id, user_id)
)

note_invites (
  id uuid pk, note_id uuid references notes on delete cascade,
  token text unique not null, created_by uuid, expires_at timestamptz not null, revoked boolean default false
)

note_items (
  id uuid pk, note_id uuid not null references notes on delete cascade,
  source_item_id uuid references items on delete set null,
  title text not null check (char_length(title) between 1 and 60),
  url text, platform text, category_name text,
  added_by uuid not null references profiles
)
-- unique partial: (note_id, source_item_id) where source_item_id is not null

note_item_likes (note_item_id uuid references note_items on delete cascade, user_id uuid, primary key (note_item_id, user_id))

note_comments (
  id uuid pk, note_item_id uuid references note_items on delete cascade,
  user_id uuid not null, body text not null check (char_length(body) between 1 and 300)
)

note_activities (
  id uuid pk, note_id uuid references notes on delete cascade,
  actor_id uuid not null,
  type text not null,             -- created|invited|joined|left|memo_updated|item_added|item_removed|liked|commented
  payload jsonb                   -- {item_title: "..."} 등
)

push_tokens (user_id uuid, token text, platform text, updated_at timestamptz, primary key (user_id, token))
```

**RLS 정책 요약**
- `items`, `item_shots`, `reminders`, `categories`: `user_id = auth.uid()`만 전체 권한.
- `notes`: 멤버만 select. update(title)·delete는 `owner_id = auth.uid()`. memo update는 멤버 전체 → 별도 RPC `update_note_memo`로 처리해 컬럼 단위 권한 보장.
- `note_items`, `note_item_likes`, `note_comments`: 해당 노트 멤버만 select/insert. `note_comments` delete는 작성자 또는 노트 소유자.
- `note_members`: 멤버 select. insert는 `accept_invite(token)` RPC로만. delete는 본인(나가기) 또는 소유자(내보내기, 단 소유자 본인 제외).
- Storage `shots` 버킷: 경로 `{user_id}/{item_id}/{shot_id}.jpg`, 본인만 read/write.

---

## 9. API (Supabase RPC / Edge Functions)

테이블 CRUD는 PostgREST + RLS로 처리한다. 아래는 로직이 필요한 엔드포인트다.

| 이름 | 종류 | 입력 | 출력 | 비고 |
| --- | --- | --- | --- | --- |
| `fetch_open_metadata` | Edge Function | `{url}` | `{title, image_url, site_name}` 또는 `{skipped:true}` | `is_closed` 도메인이면 요청 없이 `skipped` 반환 (RULE-01). 타임아웃 5초 |
| `search` | RPC | `{q, category_id?, has_reminder?, limit, offset}` | `[{kind:'item'|'note_item', id, title, matched_field, note_id?, note_title?}]` | SEARCH-01~03 |
| `merge_items` | RPC | `{link_item_id, shot_item_id}` | `{item}` | 트랜잭션. 스크린샷 레코드 이동, 메모 `' / '` 결합, 카테고리 비어 있으면 승계 |
| `set_reminder` | RPC | `{item_id, type, target_date?, lead_days?, every_days?}` | `{reminder}` | `next_fire_at` 계산, 과거면 에러 `REMINDER_IN_PAST` |
| `create_invite` | RPC | `{note_id}` | `{url, expires_at}` | 소유자만. 기존 링크 revoke |
| `accept_invite` | RPC | `{token}` | `{note_id}` | 만료·무효·인원 초과 에러 코드 반환. 이미 멤버면 note_id만 반환 |
| `update_note_memo` | RPC | `{note_id, memo, base_updated_at}` | `{memo, updated_by, updated_at, conflict:boolean}` | `base_updated_at`이 현재보다 이전이면 저장은 하되 `conflict=true` |
| `add_note_item` | RPC | `{note_id, source_item_id?}` 또는 `{note_id, title, url?}` | `{note_item}` | 활동 기록 동시 생성 |
| `transfer_ownership` | RPC | `{note_id, new_owner_id}` | ok | |
| `export_my_data` | Edge Function | `{format:'json'|'csv'}` | 서명 URL | |
| `delete_account` | Edge Function | - | ok | AUTH-04 |
| `dispatch_reminders` | pg_cron → Edge Function | - | - | 1분 주기. `next_fire_at <= now()` 조회 → `reminder_deliveries` insert (충돌 시 skip) → 푸시 → 갱신 |
| `dispatch_note_activity_push` | pg_cron → Edge Function | - | - | 1분 주기. 10분 묶음 규칙 (NOTE-10) |

**에러 코드 공통 형식**: `{ error: { code: 'NOTE_MEMBER_LIMIT', message: '…' } }`
코드 목록: `REMINDER_IN_PAST`, `INVITE_EXPIRED`, `INVITE_REVOKED`, `NOTE_MEMBER_LIMIT`, `NOTE_ITEM_LIMIT`, `NOTE_ITEM_DUPLICATE`, `NOT_NOTE_OWNER`, `TITLE_REQUIRED`, `CATEGORY_DUPLICATE`, `CATEGORY_LIMIT`.

---

## 10. 클라이언트 처리 파이프라인

아이템 1건이 저장될 때의 처리 순서. 각 단계는 실패해도 다음 단계를 막지 않는다(저장 자체는 항상 성공).

```
1. [기기] URL 추출 (NORM-01)
2. [기기] 단축 링크 해제 (NORM-03)
3. [기기] 정규화·플랫폼 판별 (NORM-02, 04)
4. [기기] 로컬 DB에 아이템 기록 (status=pending|ready) → UI 즉시 반영
5. [서버] 아이템 업로드 (오프라인이면 대기열)
6. 미리보기
   - 개방형: fetch_open_metadata → og 이미지 URL 저장, 제목 제안
   - 폐쇄형 또는 실패: [기기] LPMetadataProvider / OkHttp → 기기 캐시
7. 스크린샷 있음: [기기] 리사이즈 → Storage 업로드 → [기기] OCR → item_shots.ocr_text, items.ocr_text 갱신
8. 검색 색인: DB 트리거가 trgm 인덱스 자동 반영
```

---

## 11. 비기능 요구사항

| 구분 | 요구사항 |
| --- | --- |
| 성능 | 공유 확장 저장 1초 이내, 앱 콜드 스타트 2초 이내(중급 기기), 보관함 목록 1,000개 스크롤 60fps (FlashList) |
| 오프라인 | 저장·편집·완료 토글·스크린샷 추가는 오프라인 가능, 복구 시 동기화. 공유 노트 편집은 온라인 필요(오프라인 시 버튼 비활성 + 안내) |
| 보안 | TLS 1.2+, Storage 비공개 버킷, 서명 URL 1시간, RLS 전 테이블 적용, 초대 토큰 32바이트 랜덤 |
| 개인정보 | 개인정보처리방침에 OCR 텍스트 서버 저장 고지. 스크린샷 속 타인 정보 주의 문구 |
| 접근성 | VoiceOver/TalkBack 라벨, 최소 터치 44pt, 다이내믹 타입 대응 |
| 다국어 | MVP 한국어만. 문자열은 i18n 키로 관리 |
| 시간대 | 알림 계산은 `profiles.timezone` 기준, 서버 저장은 UTC |
| 지원 OS | iOS 16+, Android 10+ (API 29) |
| 관측 | Sentry(앱·Edge Function), 알림 발송 실패율 대시보드 |

---

## 12. 엣지 케이스

| 상황 | 기대 동작 |
| --- | --- |
| 비공개 계정 게시물 공유 | 미리보기 실패 → 플랫폼 블록. 저장·입력은 정상 |
| 인스타 스토리(24시간 후 만료) 공유 | 저장 정상. 입력 화면에서 스크린샷 추가를 강조 |
| URL이 없는 텍스트 공유 | 링크 없는 아이템 생성, 공유 텍스트를 메모 초깃값으로 |
| 이미지 11장 이상 공유 | 앞 10장만 저장, "10장까지 저장돼요" 안내 |
| 같은 링크를 노트와 보관함에 각각 저장 | 둘 다 허용 (별개 레코드) |
| 원본 아이템 삭제 후 노트 항목 | 노트 항목 유지, `source_item_id`만 null |
| 카테고리 삭제 | 아이템은 미분류, 노트 항목의 `category_name`은 유지 |
| 반복 알림 중 아이템 완료 처리 | 알림 유지 (사용자가 끄도록). 날짜 알림도 유지 |
| 기기 시간대 변경 | 다음 앱 실행 시 `profiles.timezone` 갱신 여부를 묻고, 갱신하면 예정 알림 재계산 |
| 초대 링크를 이미 멤버가 다시 엶 | 바로 노트 상세로 이동 |
| 소유자 계정 삭제 | AUTH-04 소유권 이전 규칙 |
| 공유 확장에서 로그아웃 상태 | AUTH-03 로컬 대기열 |

---

## 13. 분석 이벤트

| 이벤트 | 속성 |
| --- | --- |
| `item_saved` | source(share_ext/android_share/clipboard/in_app), platform, is_closed, has_title, has_shot, dest(me/note) |
| `item_input_completed` | minutes_since_saved, via(notification/gate/banner/card) |
| `item_input_skipped` | via |
| `shot_added` / `shot_removed` | count, screen(input/detail) |
| `preview_result` | platform, method(server_og/device), success |
| `search_performed` | q_length, filters, result_count, clicked_rank |
| `reminder_set` | type, lead_days/every_days |
| `reminder_opened` | type, hours_after_fire |
| `item_done_toggled` | category, done |
| `resurface_clicked` | days_unseen |
| `merge_suggested` / `merge_accepted` | |
| `note_created` / `note_invite_sent` / `note_invite_accepted` | channel, members_count |
| `note_item_added` | via(share_dest/from_item/direct), actor_role |
| `note_comment_added` / `note_like_toggled` | |

---

## 14. 개발 마일스톤 (구현 순서)

각 단계는 이전 단계 위에서 동작하는 상태로 끝낸다.

| 단계 | 내용 | 완료 기준 |
| --- | --- | --- |
| M0 | 모노레포·Expo Dev Client·Supabase 프로젝트·CI(lint, typecheck, test)·Sentry | 빈 앱이 iOS·Android 빌드, CI 통과 |
| M1 | AUTH, 스키마·RLS(8장 전체), 카테고리 기본값, NORM 유틸 + 단위 테스트 | NORM 표 전 케이스 통과, RLS 테스트(타인 데이터 접근 403) 통과 |
| M2 | 앱 내 아이템 CRUD, 보관함 홈(카테고리·상태 필터), 상세, 편집, 완료 토글, 오프라인 대기열 | 수동 URL 붙여넣기로 저장·수정·삭제 |
| M3 | iOS Share Extension, Android 공유 Activity, S-INPUT, 게이트, 배지, 로컬 입력 안내 알림, 중복 확인 | 6.3 흐름 실기기 확인 (Instagram, TikTok, YouTube, X, 사진 앱) |
| M4 | PREVIEW(서버 og + 기기 미리보기), 썸네일 우선순위, 기기 캐시 | 폐쇄형 미리보기 요청이 서버 로그에 0건 |
| M5 | SHOT(선택기, 업로드, 기기 OCR), CLIP(감지, 병합) | 스크린샷 글자로 검색 가능 |
| M6 | SEARCH RPC + 화면, RESURF | 5,000개 시드 데이터에서 300ms 이내 |
| M7 | 공유 노트 전체(초대 딥링크, 권한, 실시간, 활동, 푸시 묶음) | 기기 2대로 공동 편집·실시간 반영 확인 |
| M8 | REM (설정 UI, 서버 스케줄러, 푸시, 알림 탭) | 날짜·반복 알림이 정시 ±1분에 1회 발송, 서버 재시작 후 중복 없음 |
| M9 | 설정·내보내기·계정 삭제, 온보딩, 분석 이벤트, 접근성 점검 | 스토어 심사 체크리스트 통과 |

**테스트 요구사항**
- 단위: NORM, 알림 시각 계산(`next_fire_at`, 시간대·월말 포함), 병합, 검색 일치 필드 우선순위.
- 통합: RLS(권한표 모든 행), 초대 수락 에러 코드, `dispatch_reminders` 멱등성.
- E2E(Maestro 권장): 앱 내 저장 → 입력 → 검색, 노트 생성 → 초대 수락 → 공동 편집, 알림 설정 → 발송 → 탭 → 상세.
- 수동: 공유 확장·공유 Activity는 실기기 체크리스트로 검증 (자동화 어려움).

---

## 15. 오픈 이슈

| # | 내용 | 결정 필요 시점 |
| --- | --- | --- |
| 1 | 기기 미리보기 썸네일의 약관·저작권 검토 (RULE-03 범위가 충분한지) | M4 전, 법률 검토 |
| 2 | TikTok oEmbed 캡션을 제목 제안에 써도 되는지 (현재 미사용) | P1 |
| 3 | 멤버도 초대할 수 있게 할지 | 베타 피드백 |
| 4 | ~~노트 항목에 스크린샷을 함께 공유할지 (현재 불가)~~ → **2026-12-03 사용자 결정: 허용 — 노트용으로 복사.** 보관함에서 담으면 올라간 스크린샷을 서버에서 노트 전용 비공개 버킷(`note-shots/{note}/{item}/…`)으로 복사, 직접 추가는 스크린샷 선택. 노트 멤버만 보기, 담은 본인만 올리기, 항목당 10장. 항목 빼기·노트 삭제·계정 삭제 시 함께 지움. RULE-06·NOTE-05·개인정보처리방침 변경. 상세 `docs/web-mvp.md` 2-20 | ~~종결~~ |
| 5 | 무료/유료 한도 (스크린샷 장수, 노트 수) | 가격 설문 후 |
| 6 | ~~서비스명 확정 ("모아"는 가칭)~~ → **2026-12-03 "두고두고"(영문 Dugodugo)로 확정** — 콘셉트 "저장해 두고 나중에 언제든 꺼내 본다", 글로벌 대상. 반영 범위는 `docs/web-mvp.md` 2-16 | M9 전 |
| 7 | 한국어 2글자 검색 품질이 `pg_trgm`으로 충분한지, `pg_bigm` 전환 여부. **M6 결정(2026-12-01): `pg_trgm` + `ILIKE` 유지.** 검색은 사용자별로 범위를 좁힌 뒤 부분 일치를 보므로, 내 5,000개(+ 다른 사용자 5,000개)에서 한국어 1·2·3글자·OCR 검색 모두 HTTP 왕복 최대 75ms(로컬). 정확도는 `ILIKE` 부분 일치라 글자 수와 무관. 사용자당 수만 개 이상이 되면 다시 측정(`pnpm test:perf`) | ~~M6~~ 종결 |
| 8 | **링크만 붙여도 스크린샷 첫 장을 자동 등록**할지 (2026-12-01 요청: "첫 장은 기본 등록, 사용자가 추가 등록"). 스크린샷은 Storage에 올라가 서버에 저장되므로, 링크 썸네일을 스크린샷으로 쓰면 **RULE-03(썸네일은 기기에만, 서버 업로드 금지)** 과 충돌하고, 폐쇄형 SNS 이미지를 서버가 가져오면 **RULE-01** 과도 충돌한다. 개방형(og 이미지)만 허용할지·저작권 검토 결과(이슈 1)에 따를지 결정 필요. 코드에는 초안 장의 출처(`origin: 'link'`, 맨 앞 1장) 자리만 두고 자동 등록은 구현하지 않음 (`apps/app/src/features/shots/draft-shots.ts`) | 이슈 1 법률 검토 후 |
| 9 | ~~가봤어요·해봤어요(RECORD-01) 유지~~ → **2026-12-03 사용자 결정: 기능 전체 삭제.** 상세 완료 버튼, 카드의 '✓ 해봤어요 날짜', 홈 상태 필터(CAT-04), 검색 '완료만'(SEARCH-03 일부), 다시 보기의 미완료 조건(RESURF-01), DB `items.is_done`·`done_at`·제약을 모두 없앴다(마이그레이션 `20261208000000_remove_done_record.sql`). 업데이트 전 기기에 쌓인 대기 작업의 해당 필드는 보낼 때 뺀다. 상세는 `docs/web-mvp.md` 2-19 | ~~종결~~ |

---

## 부록 A. 권장 프로젝트 구조

```
moa/
├─ apps/mobile/                 # Expo 앱
│  ├─ app/                      # expo-router 화면 (tabs: archive, search, notes, alerts)
│  ├─ src/features/             # items, shots, search, notes, reminders, clipboard, auth
│  ├─ src/lib/normalize/        # NORM 유틸 + __tests__
│  ├─ src/lib/offline-queue/
│  ├─ modules/share-ios/        # Swift Share Extension (config plugin)
│  ├─ modules/share-android/    # Kotlin 공유 Activity
│  ├─ modules/link-preview/     # LPMetadataProvider / OkHttp og 파서
│  └─ modules/ocr/              # Vision / ML Kit
├─ supabase/
│  ├─ migrations/               # 8장 스키마, RLS, 트리거, 인덱스
│  ├─ functions/                # fetch_open_metadata, dispatch_reminders, dispatch_note_activity_push, export_my_data, delete_account
│  └─ tests/                    # RLS·RPC 테스트 (pgTAP)
├─ e2e/                         # Maestro 플로우
└─ docs/PRD.md                  # 이 문서
```

## 부록 B. 화면 문구 기준

| 상황 | 문구 |
| --- | --- |
| 입력 화면 제목 | 어떤 게시물인지 직접 기록해 주세요 |
| 폐쇄형 안내 | {플랫폼} 게시물은 모아가 내용을 읽지 않아요. 내가 적은 제목·카테고리·메모로 나중에 찾을 수 있어요. |
| 나중에 하기 | 나중에 하기 (제목이 없으면 검색되지 않아요) |
| 입력 안내 알림 | 방금 저장한 게시물에 제목을 붙여 주세요 |
| 홈 배너 | 제목을 입력해야 검색되는 항목이 {N}개 있어요 |
| 다시 보기 | 다시 볼 때가 됐어요 · {N}일 동안 안 봤어요 |
| 병합 제안 | 같은 게시물인가요? |
| 클립보드 | 복사한 {플랫폼} 링크를 저장할까요? |
| 노트 편집 안내 | 초대된 멤버도 메모·항목·댓글을 똑같이 편집할 수 있어요 |
