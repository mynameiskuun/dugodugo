# 스테이징 배포 (Supabase 스테이징 + Vercel Preview)

> 목적: 카카오·Google 실제 로그인과 PWA(설치·서비스 워커·공유 대상·오프라인)를 **어느 기기에서나 HTTPS로** 확인한다.
> 로컬 개발은 그대로 `pnpm db:start` + 개발용 테스트 계정(`build-commands.md` 0-1)으로 한다.

**왜 로컬로는 안 되나:** Google OAuth는 redirect URI에 http·IP 주소를 허용하지 않는다(localhost만 예외). 서비스 워커도 HTTPS(또는 localhost)에서만 동작한다. 그래서 다른 기기에서 "완벽히" 확인하려면 HTTPS 도메인이 필요하다.

```
기기 브라우저 ──https──▶ Vercel Preview (정적 dist/)
     │                         └ EXPO_PUBLIC_SUPABASE_URL = https://<ref>.supabase.co
     └──https──▶ Supabase 스테이징 (DB·Auth·Storage)
                   └ OAuth 콜백: https://<ref>.supabase.co/auth/v1/callback ◀── 카카오 / Google
```

`<ref>` = Supabase 프로젝트 ID, `<team>` = Vercel 팀(계정) slug.

---

## 1. Supabase 스테이징 프로젝트 (계정 보유자)

1. [supabase.com](https://supabase.com) → New project. 이름 `moa-staging`, 리전 **Northeast Asia (Seoul)**. DB 비밀번호는 비밀번호 관리자에 보관.
2. 마이그레이션 적용 (저장소 루트):
   ```powershell
   pnpm exec supabase login
   ```
   ```powershell
   pnpm exec supabase link --project-ref <ref>
   ```
   ```powershell
   pnpm exec supabase db push
   ```
   - `db push`는 `supabase/migrations`만 적용한다. **`--include-seed`를 붙이지 않는다** — `seed.sql`의 개발용 테스트 계정은 로컬 전용이다.
   - `supabase config push`도 쓰지 않는다 (`config.toml`의 localhost 설정이 스테이징 Auth 설정을 덮어쓴다). Auth 설정은 아래 대시보드에서 한다.
3. 키 확인: Project Settings → **API Keys** → **Publishable key** (`sb_publishable_...`). Secret key는 어디에도 넣지 않는다.

## 2. OAuth 공급자 (콘솔 보유자)

콜백 URI는 둘 다 **`https://<ref>.supabase.co/auth/v1/callback`** 하나다.

### 카카오 ([developers.kakao.com](https://developers.kakao.com)) — 이메일을 받지 않는 custom OIDC 공급자

> Supabase **기본 카카오 공급자는 쓰지 않는다.** 기본 공급자는 scope에 `account_email`을 항상 넣어서, 비즈 앱이 아니면 카카오가 **KOE205(설정하지 않은 동의항목: account_email)** 로 거부한다. 대신 scope를 `openid profile_nickname profile_image`로 정한 custom OIDC 공급자 **`custom:kakao`** 를 쓴다 (앱: `features/auth/oauth-types.ts`).

1. 내 애플리케이션 → 앱 선택(없으면 생성) → **카카오 로그인 활성화**, 같은 화면의 **OpenID Connect 활성화**도 켠다.
2. 카카오 로그인 → **Redirect URI**에 위 콜백 URI 등록.
3. 보안 → **Client Secret** 발급·활성화.
4. 동의항목: **닉네임, 프로필 사진만** 설정한다. **카카오계정(이메일)은 설정하지 않는다.**
5. Supabase 대시보드 → Authentication → Sign In / Providers → 기본 **Kakao는 꺼 둔다(Disabled).**
6. `custom:kakao` 등록 (저장소 루트, PowerShell). 값은 이 창에서만 쓰고 파일에 저장하지 않는다:
   ```powershell
   $env:SUPABASE_URL="https://<ref>.supabase.co"; $env:SUPABASE_SECRET_KEY="<Secret key sb_secret_...>"; $env:KAKAO_REST_API_KEY="<REST API 키>"; $env:KAKAO_CLIENT_SECRET="<Client Secret>"
   ```
   ```powershell
   pnpm kakao:oidc
   ```
   - `생성 완료: custom:kakao … scopes: openid profile_nickname profile_image, email_optional: true`가 나오면 성공. 다시 실행하면 갱신된다.
   - Supabase 대시보드 Sign In / Providers 하단 **Custom Providers**에 `custom:kakao`가 보인다. 그 화면의 **Callback URL**이 2번에 등록한 URI와 같은지 확인한다.
   - 로그인이 카카오 토큰 단계에서 실패하면(PKCE 미지원 의심) `$env:KAKAO_PKCE="false"`를 추가해 다시 실행한다.
   - 끝나면 창을 닫거나 `Remove-Item Env:SUPABASE_SECRET_KEY, Env:KAKAO_CLIENT_SECRET`.

### 로그인 후 `http://localhost:3000`으로 이동하는 경우
Supabase는 요청한 돌아올 주소(`redirectTo` = 앱 주소)가 **Redirect URLs 허용 목록에 없으면 Site URL로 보낸다.** 클라우드 프로젝트의 Site URL 기본값이 `http://localhost:3000`이다. → 3장 **URL Configuration**에서 Site URL을 스테이징 앱 주소로 바꾸고, 앱 주소를 Redirect URLs에 `…/**` 형태로 추가한다 (http/https·하위 경로까지 정확히).

### Google ([console.cloud.google.com](https://console.cloud.google.com))
1. OAuth 동의 화면: 사용자 유형 External, 게시 상태 **Testing** → **테스트 사용자**에 로그인할 Google 계정 추가 (Testing 상태에선 목록에 있는 계정만 로그인 가능).
2. 사용자 인증 정보 → OAuth 클라이언트 ID(웹 애플리케이션) → **승인된 리디렉션 URI**에 위 콜백 URI 등록.
3. Supabase 대시보드 → Providers → **Google**: Enable, Client ID / Client Secret 입력.

## 3. Supabase Auth URL 설정 (대시보드)

Authentication → **URL Configuration**
- **Site URL**: 스테이징 대표 주소 (예: Vercel 브랜치 별칭 `https://moa-git-<branch>-<team>.vercel.app`, 또는 스테이징용 고정 도메인)
- **Redirect URLs**: `https://*-<team>.vercel.app/**` — 모든 Preview 배포 주소 허용. 앱은 로그인 후 `window.location.origin`으로 돌아온다(`features/auth/oauth.web.ts`).

## 4. Vercel 프로젝트 (계정 보유자)

1. [vercel.com](https://vercel.com) → Add New → Project → GitHub 저장소 `moa` Import.
2. **Root Directory는 저장소 루트 그대로.** 빌드 설정은 루트 `vercel.json`이 정한다 (설치 `pnpm install --frozen-lockfile`, 빌드 `pnpm --filter @moa/app build:web`, 출력 `apps/app/dist`).
3. Settings → **Environment Variables** (환경: **Preview**):

   | 이름 | 값 |
   | --- | --- |
   | `EXPO_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Publishable key (`sb_publishable_...`) |
   | `ENABLE_EXPERIMENTAL_COREPACK` | `1` (루트 `package.json`의 `packageManager` pnpm 버전을 쓰게 함) |

   - `EXPO_PUBLIC_*`는 번들에 그대로 들어가는 공개 값이다. **secret / service_role 키는 넣지 않는다.**
   - `EXPO_PUBLIC_DEV_LOGIN_PASSWORD`는 넣지 않는다 (개발용 테스트 로그인은 운영 빌드·클라우드 주소에서 어차피 숨겨진다).
   - Production 환경 변수는 운영 Supabase 프로젝트를 만들 때 따로 넣는다.
   - 빌드 첫 단계(`scripts/check-web-env.mjs`)가 Vercel 빌드에서 위 값을 검사해, **값 누락·http·로컬/사설망 주소·secret 키·개발용 비밀번호**가 있으면 빌드를 멈춘다 (값은 로그에 찍지 않는다).
   - `vercel.json`이 기본 보안 헤더(`nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, 카메라·마이크·위치 권한 차단)를 붙인다.
4. 브랜치를 push하면 Preview 배포가 생긴다 (PR이 있으면 PR에 주소가 달린다).

## 5. 첫 배포 확인 체크리스트

| 확인 | 방법 |
| --- | --- |
| 앱 로드 | Preview 주소 접속 → 로그인 화면. 개발용 테스트 계정 상자가 **보이지 않아야** 한다 |
| 카카오·Google 로그인 | 휴대폰에서 각각 로그인 → 프로필 입력 → 보관함. 실패 시 카카오 `KOE006`·Google `redirect_uri_mismatch` = 2장 콜백 URI 오타, Supabase로 돌아온 뒤 실패 = 3장 Redirect URLs |
| 동적 경로 (`vercel.json` rewrites) | 항목 상세에서 **새로고침**, 상세 주소를 새 탭에 직접 붙여넣기 → 404 없이 열려야 한다. 404면 rewrite 대상을 `/items/[id].html`로 바꿔 본다 (Expo 문서에 정적 출력용 Vercel rewrite 예시가 없어 첫 배포에서 확인 필요) |
| 서비스 워커 헤더 | `curl -I https://<preview>/sw.js` → `Cache-Control: no-cache` |
| PWA·오프라인 | Android Chrome "홈 화면에 추가" → 설치된 앱에서 저장 → 비행기 모드로 앱 다시 열기 → 저장 → 연결 후 업로드 확인 |
| 공유 대상 | 설치된 PWA에 다른 앱에서 링크 공유 → `/share` 진입 (S-INPUT은 M3) |

## 6. 이후 운영

- 새 마이그레이션이 생기면 스테이징에 `pnpm exec supabase db push` (CI 자동화는 후속 과제).
- 스테이징 DB에는 실제 계정이 쌓인다. 테스트 후 정리는 대시보드 Authentication → Users에서 삭제(프로필·아이템은 cascade 삭제).
