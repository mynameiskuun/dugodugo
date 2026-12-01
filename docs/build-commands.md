# 빌드·확인 명령어 (환경별)

> EAS 명령은 모두 `apps/app`에서 실행. 프로필은 `apps/app/eas.json` 참고 (development·preview = APK / production = AAB).

---

## 0. 로컬 Supabase (최초 1회 + 개발 시작 시)

- 사전 설치: **Docker Desktop** (Windows는 WSL2 백엔드). 실행 중이어야 한다 — 꺼져 있으면 `failed to connect to the docker API at npipe:////./pipe/docker_engine`.
- `supabase/.env.example` → `supabase/.env` 복사 후 OAuth 키 입력 (로그인 시험 안 하면 더미 값도 가능).

```bash
pnpm db:start        # 로컬 스택 기동 + apps/app/.env.local 자동 생성 (URL·publishable 키)
pnpm env:local       # 스택이 이미 떠 있을 때 .env.local 만 다시 생성
pnpm env:lan         # 같은 Wi-Fi 휴대폰용: Supabase URL을 PC의 사설망 IP로 (개발 서버 재시작 필요)
pnpm db:reset        # DB 초기화 + 마이그레이션 + supabase/seed.sql(테스트 계정)
pnpm db:test         # pgTAP
pnpm test:integration  # 실제 로컬 API·RLS로 대기열 전송 검증 (Jest)
pnpm test:perf         # 성능 측정 (SEARCH-04 검색 5,000개 300ms) — 통합 테스트와 따로
pnpm db:stop
```

- 로컬 개발 프로필은 `apps/app/.env.local` 하나다. Expo가 `.env`보다 우선하므로 다른 값이 섞이지 않는다. 단 **셸 환경변수가 가장 우선**이니 `EXPO_PUBLIC_SUPABASE_*`를 셸에 설정해 두지 말 것. 개발 서버 콘솔의 `[supabase] <url>` 로그로 접속 대상을 확인.
- `.env.local`은 `expo export`(build:web)에도 적용된다. 로컬에서 만든 `dist/`는 로컬 스택을 가리키므로 **배포용으로 올리지 않는다** — 배포 빌드는 Vercel 환경변수로 Vercel에서 한다.

### 0-1. 로그인 없이 이후 흐름 확인 (개발용 테스트 계정)

- 개발 서버(`pnpm dev`)의 로그인 화면 아래 **"개발 모드 · 로컬 Supabase"** 상자에서 바로 로그인한다.
  - 테스트 계정 1 (`dev1@moa.test`): 프로필 있음 → 바로 보관함
  - 테스트 계정 2 (`dev2@moa.test`): 프로필 없음 → 온보딩(프로필 입력)부터
- 계정은 `supabase/seed.sql`이 만든다 (`db:start`·`db:reset` 때 적용, 로컬 전용). 비밀번호는 `.env.local`의 `EXPO_PUBLIC_DEV_LOGIN_PASSWORD`.
- 보이는 조건: 개발 빌드(`__DEV__`) + Supabase 주소가 로컬·사설망 + 비밀번호 설정. **운영 빌드(`build:web`)에는 코드·계정·비밀번호가 포함되지 않는다** (빌드 결과에서 확인함).
- 로그인이 안 되면 `pnpm db:reset`으로 시드를 다시 넣는다.

### 0-2. 휴대폰에서 개발 서버 확인

| 방법 | 절차 | 한계 |
| --- | --- | --- |
| **같은 Wi-Fi (iPhone·Android)** | ① `pnpm env:lan` → 개발 서버 재시작 ② PC 방화벽에서 8081·54321 허용(관리자 PowerShell, 아래) ③ 휴대폰에서 `http://<PC IP>:8081` | `http://IP`는 보안 출처가 아니라 **서비스 워커 미동작** → "완전 오프라인 재실행"은 확인 불가 (저장·필터·대기열은 가능). 끝나면 `pnpm env:local`로 되돌린다 |
| **Android USB** | Android platform-tools 설치 → `adb reverse tcp:8081 tcp:8081`, `adb reverse tcp:54321 tcp:54321` → 휴대폰에서 `http://localhost:8081` | 없음 (`localhost`라 서비스 워커 동작, `.env.local` 변경 불필요). PC Chrome `chrome://inspect`로 휴대폰 콘솔 확인 |

방화벽 규칙은 **관리자 권한 PowerShell**에서 실행한다 (일반 창은 "액세스가 거부되었습니다"). Wi-Fi가 **공용(Public)** 네트워크로 잡혀 있으면 Private 규칙이 적용되지 않으니, 집·사무실 등 신뢰하는 Wi-Fi일 때만 개인(Private)으로 바꾼다. 같은 서브넷에서만 접속을 허용한다.

```powershell
Get-NetConnectionProfile                                                   # NetworkCategory 확인
Set-NetConnectionProfile -InterfaceAlias "Wi-Fi" -NetworkCategory Private  # 신뢰하는 네트워크일 때만
New-NetFirewallRule -DisplayName "moa dev (8081, 54321)" -Direction Inbound -Protocol TCP -LocalPort 8081,54321 -Action Allow -Profile Private -RemoteAddress LocalSubnet
Remove-NetFirewallRule -DisplayName "moa dev (8081, 54321)"                 # 테스트 끝나면 삭제
```

---

## 1. 웹 (PWA) — Windows / Mac 공통

```bash
pnpm dev                                    # 개발 서버 http://localhost:8081
pnpm --filter @moa/app build:web            # 정적 빌드 → apps/app/dist (+ 서비스 워커 precache 목록·버전 생성)
npx serve apps/app/dist                     # 배포 결과물 로컬 확인 http://localhost:3000
```

---

## 2. 공통 사전 점검

```bash
pnpm lint && pnpm typecheck && pnpm test
pnpm --filter @moa/app doctor               # expo-doctor
```

---

## 3. EAS 최초 설정 (한 번만)

```bash
npm i -g eas-cli
eas login
cd apps/app
eas init                                    # extra.eas.projectId 추가
eas credentials                             # 서명 키 관리 (선택)
```

---

## 4. Windows PC — Android

### 4-1. EAS 클라우드 빌드
```bash
cd apps/app
eas build -p android --profile development
eas build -p android --profile preview
eas build -p android --profile production
```

### 4-2. 에뮬레이터(AVD)에서 확인
```bash
cd apps/app
eas build:run -p android --latest           # 최신 APK 설치·실행
pnpm start                                  # development 빌드일 때 dev 서버 (expo start --dev-client)
```

### 4-3. EAS 없이 로컬 빌드 (Android SDK·JDK 필요)
```bash
pnpm --filter @moa/app android              # expo run:android
```

### 4-4. USB 실물 기기 + PC 미러링
```bash
adb devices
adb install path/to/app.apk
scrcpy                                      # winget install Genymobile.scrcpy
```

### 4-5. Play Store 제출
```bash
cd apps/app
eas submit -p android --profile production --latest   # internal 트랙, draft
```

> Windows에서는 iOS 빌드·확인 불가. `eas build --local`은 WSL에서만.

---

## 5. Mac PC — iOS

### 5-1. 초기 세팅 (한 번만)
```bash
xcode-select --install                      # Xcode는 App Store에서 설치 (SDK 58이 요구하는 버전은 Expo 문서 확인)
sudo xcodebuild -license accept
brew install node@24 cocoapods watchman     # .nvmrc = 24
corepack enable                             # package.json packageManager의 pnpm 버전 사용
npm i -g eas-cli                            # EAS 빌드할 때만
git clone https://github.com/mynameiskuun/moa.git moa && cd moa
git switch dev                              # 기본 브랜치(main)는 오래됨. 아직 merge 안 된 작업은 해당 feat/… 브랜치로
pnpm install                                # 루트 devDependency로 Supabase CLI도 설치됨
```
- **로컬 Supabase**: Docker Desktop for Mac을 켠 뒤 `cp supabase/.env.example supabase/.env`(OAuth 키는 더미 가능) → `pnpm db:start`. `apps/app/.env.local`이 생성된다. Windows의 docker PATH 설정(handover 4장)은 Mac에서는 필요 없다.
- 먼저 웹으로 확인: `pnpm dev` → Safari·Chrome에서 `http://localhost:8081`. 개발용 로그인 버튼(`dev1@moa.test`)이 보이면 Supabase 연결 정상.

### 5-2. 시뮬레이터 (Apple Developer 가입 불필요)
```bash
cd apps/app
npx expo run:ios                            # prebuild(ios/ 생성) + pod install + Debug 빌드 + 설치 + Metro 실행
npx expo run:ios --device "iPhone 16"       # 기종 지정
npx expo run:ios --configuration Release    # Release 빌드로 확인
pnpm start                                  # 이후 JS 서버만 재시작 (.env.local 바꾸면 pnpm start -c)
```
- 시뮬레이터는 Mac의 `127.0.0.1`을 그대로 쓰므로 `.env.local`(로컬 Supabase)을 바꾸지 않아도 된다. 로그인 화면의 개발용 로그인 버튼이 네이티브에서도 보인다(`__DEV__` + 로컬 주소).
- **공유 흐름 확인(iOS 공유 시트 연결 전)**: 딥링크로 `/share`를 직접 연다. expo-router가 `moa://` 경로를 라우트로 연결한다.
  ```bash
  xcrun simctl openurl booted "moa://share?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DdQw4w9WgXcQ"
  ```
- 현재 네이티브에서 **동작하지 않는 것(의도된 빈 구현)**: OS 공유 시트에 "모아" 노출(Share Extension 미구현), 앱 아이콘 배지(`lib/app-badge.ts`), [붙여넣기] 버튼(`lib/clipboard.ts`, 버튼 숨김). 카카오·Google 로그인은 `moa://auth/callback`으로 돌아오는 구조지만 실기기 미검증.
- `ios/`는 gitignore 대상(CNG)이라 커밋하지 않는다.

### 5-3. 실물 iPhone — 무료 Apple ID (7일 만료)
```bash
cd apps/app
npx expo run:ios --device                   # USB 연결 + 기기 개발자 모드 ON
```
- iPhone은 Mac의 `127.0.0.1`에 닿지 않는다 → `pnpm env:lan`(Supabase URL을 Mac의 사설망 IP로) 후 `pnpm start -c`. macOS 방화벽이 켜져 있으면 Docker·Node의 들어오는 연결 허용. 끝나면 `pnpm env:local`.
- `http://<IP>` 접속이 iOS ATS(평문 HTTP 차단)에 막히는지는 아직 확인 안 함 — 막히면 시뮬레이터로 확인하거나 스테이징(HTTPS) Supabase를 쓴다.

### 5-4. EAS 빌드 (Apple Developer 유료 가입 필요)
```bash
cd apps/app
eas device:create                           # 테스트 기기 UDID 등록
eas build -p ios --profile development
eas build -p ios --profile preview
eas build -p ios --profile production
eas build:run -p ios --latest               # 시뮬레이터 빌드 설치·실행 (simulator 프로필 필요)
```

### 5-5. TestFlight / App Store 제출
```bash
cd apps/app
eas submit -p ios --latest
```

### 5-6. 문제 해결
```bash
cd apps/app
npx expo prebuild --clean -p ios
cd ios && pod install && cd ..
```

> Mac에서도 Android(4장) 명령은 동일하게 사용 가능.

---

## 6. 빌드 조회·관리 (공통)

```bash
cd apps/app
eas build:list --platform android --limit 5
eas build:view <build-id>
eas build:cancel
eas build:version:get -p android
eas config --profile production             # 최종 적용 설정 확인
```

### 자주 쓰는 옵션
| 옵션 | 용도 |
| --- | --- |
| `--local` | 로컬 머신에서 빌드 (Mac/Linux/WSL) |
| `--non-interactive` | CI용 (`EXPO_TOKEN` 필요) |
| `--no-wait` | 큐 등록 후 종료 |
| `--clear-cache` | 캐시 무시 |
| `--auto-submit` | 빌드 후 자동 제출 |

---

## 미비 사항 (필요 시 추가)
- `eas.json`에 iOS 시뮬레이터 프로필 없음 → `"ios": { "simulator": true }` 프로필 추가 필요
- `submit.production`에 iOS 설정 없음
- `expo-updates` 미설치 → `eas update`(OTA) 사용 불가
