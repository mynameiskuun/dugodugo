# 빌드·확인 명령어 (환경별)

> EAS 명령은 모두 `apps/app`에서 실행. 프로필은 `apps/app/eas.json` 참고 (development·preview = APK / production = AAB).

---

## 0. 로컬 Supabase (최초 1회 + 개발 시작 시)

- 사전 설치: **Docker Desktop** (Windows는 WSL2 백엔드). 실행 중이어야 한다 — 꺼져 있으면 `failed to connect to the docker API at npipe:////./pipe/docker_engine`.
- `supabase/.env.example` → `supabase/.env` 복사 후 OAuth 키 입력 (로그인 시험 안 하면 더미 값도 가능).

```bash
pnpm db:start        # 로컬 스택 기동 + apps/app/.env.local 자동 생성 (URL·publishable 키)
pnpm env:local       # 스택이 이미 떠 있을 때 .env.local 만 다시 생성
pnpm db:test         # pgTAP
pnpm test:integration  # 실제 로컬 API·RLS로 대기열 전송 검증 (Jest)
pnpm db:stop
```

- 로컬 개발 프로필은 `apps/app/.env.local` 하나다. Expo가 `.env`보다 우선하므로 다른 값이 섞이지 않는다. 단 **셸 환경변수가 가장 우선**이니 `EXPO_PUBLIC_SUPABASE_*`를 셸에 설정해 두지 말 것. 개발 서버 콘솔의 `[supabase] <url>` 로그로 접속 대상을 확인.
- `.env.local`은 `expo export`(build:web)에도 적용된다. 로컬에서 만든 `dist/`는 로컬 스택을 가리키므로 **배포용으로 올리지 않는다** — 배포 빌드는 Vercel 환경변수로 Vercel에서 한다.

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
xcode-select --install                      # Xcode는 App Store에서 설치
sudo xcodebuild -license accept
brew install node@24 cocoapods watchman     # .nvmrc = 24
corepack enable
npm i -g eas-cli
git clone <repo> moa && cd moa
pnpm install
```

### 5-2. 시뮬레이터 (Apple Developer 가입 불필요)
```bash
cd apps/app
npx expo run:ios
npx expo run:ios --device "iPhone 16"       # 기종 지정
npx expo run:ios --configuration Release    # Release 빌드로 확인
pnpm start                                  # 이후 JS 서버만 재시작
```

### 5-3. 실물 iPhone — 무료 Apple ID (7일 만료)
```bash
cd apps/app
npx expo run:ios --device                   # USB 연결 + 기기 개발자 모드 ON
```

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
