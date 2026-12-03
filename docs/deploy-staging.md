# 스테이징 배포 (dev 브랜치 → Supabase 스테이징 + Vercel)

> 목적: 카카오·Google 실제 로그인과 PWA(설치·서비스 워커·공유 대상·오프라인)를 **어느 기기에서나 HTTPS로** 확인한다.
> 로컬 개발은 그대로 `pnpm db:start` + 개발용 테스트 계정(`build-commands.md` 0-1)으로 한다.

**왜 로컬로는 안 되나:** Google OAuth는 redirect URI에 http·IP 주소를 허용하지 않는다(localhost만 예외). 서비스 워커도 HTTPS(또는 localhost)에서만 동작한다. 그래서 다른 기기에서 "완벽히" 확인하려면 HTTPS 도메인이 필요하다.

```
기기 브라우저 ──https──▶ Vercel Preview (정적 dist/)
     │                         └ EXPO_PUBLIC_SUPABASE_URL = https://<ref>.supabase.co
     └──https──▶ Supabase 스테이징 (DB·Auth·Storage)
                   └ OAuth 콜백: https://<ref>.supabase.co/auth/v1/callback ◀── 카카오 / Google
```

`<ref>` = Supabase 프로젝트 ID, `<project>` = Vercel 프로젝트 이름, `<team>` = Vercel 팀(계정) slug.

## 0. 브랜치와 환경

```
기능 브랜치 (feat/…, fix/…)  ──PR──▶  dev  ──확인 후 PR──▶  main
   CI만 (배포 없음)                    CI + 스테이징 배포           CI + 운영 배포
```

| 브랜치 | CI | Vercel | Supabase | 로그인 |
| --- | --- | --- | --- | --- |
| 기능 브랜치 | PR에서 실행 | 빌드 건너뜀 | 로컬(`pnpm db:start`) | 개발용 테스트 계정 |
| **dev** | push·PR에서 실행 + **스테이징 마이그레이션 자동 적용** | Vercel 프로젝트 **dugodugo-dev**의 Production 배포 (`https://dugodugo-dev.vercel.app` 등, Domains에 표시된 값) | **스테이징** | 실제 카카오·Google |
| main | push·PR에서 실행 + **운영 마이그레이션(승인 후)** | Vercel 프로젝트 **dugodugo-prod**의 Production 배포(Production 환경변수가 없으면 빌드가 멈춤) | 운영 | 실제 카카오·Google(운영 앱) |

- **Vercel 프로젝트 2개가 같은 저장소를 본다**(2026-12-03): dugodugo-dev(스테이징)·dugodugo-prod(운영). 각 프로젝트는 **자기 Production 브랜치만** 빌드한다 — `scripts/vercel-ignore-build.sh`가 `VERCEL_ENV=production`일 때만 빌드하고 나머지(다른 프로젝트의 브랜치, 기능 브랜치, PR 미리보기)는 건너뛴다.
- 어느 브랜치를 빌드할지는 각 프로젝트의 **Settings → Environments → Production → Branch Tracking**에서 정한다: dugodugo-dev = `dev`, dugodugo-prod = `main`. 환경변수도 두 프로젝트 모두 **Production 칸**에만 넣는다.
- ⚠️ 프로젝트 하나에 두 브랜치를 다 빌드하게 두면(예전 `DEPLOY_BRANCHES="dev main"`) 서로의 브랜치를 엉뚱한 환경변수로 빌드해 실패한다. 운영 설정은 **`docs/deploy-production.md`**.
- 모든 테스트용 설정값(Vercel 환경변수, Supabase Site URL·Redirect URLs, GitHub secrets)은 **dev**를 기준으로 한다.

---

## 1. Supabase 스테이징 프로젝트 (계정 보유자)

1. [supabase.com](https://supabase.com) → New project. 이름 `moa-staging`, 리전 **Northeast Asia (Seoul)**. DB 비밀번호는 비밀번호 관리자에 보관.
2. 첫 마이그레이션 적용 (이후에는 dev에 merge될 때 CI가 자동 적용 — 7장). 저장소 루트에서:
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
- **Site URL**: dugodugo-dev 프로젝트의 Production 주소 (Vercel → dugodugo-dev → Settings → Domains에 표시된 값 그대로, 예: `https://dugodugo-dev.vercel.app`)
- **Redirect URLs**: `<위 주소>/**` — 앱은 로그인 후 `window.location.origin`으로 돌아온다(`features/auth/oauth.web.ts`).
- 예전 주소(`…-git-dev-….vercel.app`, Preview 시절)는 Branch Tracking을 `dev`로 바꾼 뒤 지운다.

## 4. Vercel 프로젝트 (계정 보유자)

1. [vercel.com](https://vercel.com) → Add New → Project → GitHub 저장소 `moa` Import. 프로젝트 이름 **`dugodugo-dev`** (운영은 같은 저장소로 `dugodugo-prod`를 하나 더 — `deploy-production.md` 4장).
2. **Root Directory는 저장소 루트 그대로.** 빌드 설정은 루트 `vercel.json`이 정한다 (설치 `pnpm install --frozen-lockfile`, 빌드 `pnpm --filter @moa/app build:web`, 출력 `apps/app/dist`).
3. Settings → **Environment Variables** — 환경 **Production**만 선택 (이 프로젝트의 Production = dev 브랜치, 4번):

   | 이름 | 값 |
   | --- | --- |
   | `EXPO_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Publishable key (`sb_publishable_...`) |
   | `ENABLE_EXPERIMENTAL_COREPACK` | `1` (루트 `package.json`의 `packageManager` pnpm 버전을 쓰게 함) |
   | `EXPO_PUBLIC_VAPID_PUBLIC_KEY` | M8 웹 푸시 **공개키** (6-1). 비밀키를 넣으면 빌드 검사가 막는다 |

   - `EXPO_PUBLIC_*`는 번들에 그대로 들어가는 공개 값이다. **secret / service_role 키는 넣지 않는다.**
   - `EXPO_PUBLIC_DEV_LOGIN_PASSWORD`는 넣지 않는다 (개발용 테스트 로그인은 운영 빌드·클라우드 주소에서 어차피 숨겨진다).
   - 이 값들은 **dugodugo-dev 프로젝트에만**. 운영 프로젝트(dugodugo-prod)에는 운영 값만(`docs/deploy-production.md` 4장).
   - 빌드 첫 단계(`scripts/check-web-env.mjs`)가 Vercel 빌드에서 위 값을 검사해, **값 누락·http·로컬/사설망 주소·secret 키·개발용 비밀번호**가 있으면 빌드를 멈춘다 (값은 로그에 찍지 않는다).
   - `vercel.json`이 기본 보안 헤더(`nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, 카메라·마이크·위치 권한 차단)를 붙인다.
4. Settings → **Environments → Production → Branch Tracking = `dev`** (예전 메뉴 위치 Settings → Git → Production Branch는 없어졌다).
5. dev에 push(merge)되면 dev 배포가 갱신된다. 기능 브랜치·main 커밋에는 이 프로젝트에서 "Ignored Build Step"으로 표시된다 (실패 아님). 빌드 로그 첫 줄에 `Vercel: Production 배포('dev' 브랜치) → 빌드`가 보이면 정상.

## 5. 첫 배포 확인 체크리스트

| 확인 | 방법 |
| --- | --- |
| 앱 로드 | dev 주소 접속 → 로그인 화면. 개발용 테스트 계정 상자가 **보이지 않아야** 한다 |
| 카카오·Google 로그인 | 휴대폰에서 각각 로그인 → 프로필 입력 → 보관함. 실패 시 카카오 `KOE006`·Google `redirect_uri_mismatch` = 2장 콜백 URI 오타, Supabase로 돌아온 뒤 실패 = 3장 Redirect URLs |
| 동적 경로 (`vercel.json` rewrites) | 항목 상세에서 **새로고침**, 상세 주소를 새 탭에 직접 붙여넣기 → 404 없이 열려야 한다. 404면 rewrite 대상을 `/items/[id].html`로 바꿔 본다 (Expo 문서에 정적 출력용 Vercel rewrite 예시가 없어 첫 배포에서 확인 필요) |
| 서비스 워커 헤더 | `curl -I https://<preview>/sw.js` → `Cache-Control: no-cache` |
| PWA·오프라인 | Android Chrome "홈 화면에 추가" → 설치된 앱에서 저장 → 비행기 모드로 앱 다시 열기 → 저장 → 연결 후 업로드 확인 |
| 공유 대상 | 설치된 PWA에 다른 앱에서 링크 공유 → `/share` 진입 (S-INPUT은 M3) |

## 6. 이후 운영

- 새 마이그레이션은 dev에 merge되면 CI `staging-db` job이 앱·DB 테스트 통과 후 스테이징에 적용한다 (seed 제외). secrets가 없으면 건너뛰고 Actions에 notice를 남긴다.
- Edge Function(`supabase/functions/*`, 예: M4 `fetch_open_metadata`)도 같은 job이 `supabase functions deploy --use-api`로 배포한다. 함수별 설정(`verify_jwt`)은 `supabase/config.toml`의 `[functions.<이름>]`. 배포 확인: 대시보드 Edge Functions → Logs에서 `{"fn":"fetch_open_metadata",…}` 줄(호스트·결과만 남김).
- 로그인 직후 `42501 permission denied for table …` = 테이블 GRANT 누락. 2026-05-30 이후 만든 Supabase 프로젝트는 `public` 테이블에 자동 권한을 주지 않으므로(2026-10-30부터 기존 프로젝트도) 새 테이블·함수는 마이그레이션에서 `grant`를 명시한다 (`20261201100000_explicit_table_grants.sql` 참고).
- 스테이징 DB에는 실제 계정이 쌓인다. 테스트 후 정리는 대시보드 Authentication → Users에서 삭제(프로필·아이템은 cascade 삭제).

## 6-1. M8 알림 발송 설정 (웹 푸시, 처음 한 번)

알림은 pg_cron(1분) → `run_dispatch()` → Edge Function `dispatch_notifications` → 브라우저 푸시 서비스로 나간다. 아래 값이 없으면 `run_dispatch()`는 아무것도 하지 않는다(알림 기록·화면은 동작, 푸시만 안 감).

1. **VAPID 키쌍 만들기** (스테이징 전용, 로컬 키를 재사용하지 않는다). 저장소 루트에서 — 값은 화면에만 나오고 파일로 남지 않는다:
   ```powershell
   node -e "const c=require('crypto');const k=c.generateKeyPairSync('ec',{namedCurve:'prime256v1'});const p=k.publicKey.export({format:'jwk'}),s=k.privateKey.export({format:'jwk'});console.log('PUBLIC='+Buffer.concat([Buffer.from([4]),Buffer.from(p.x,'base64url'),Buffer.from(p.y,'base64url')]).toString('base64url'));console.log('PRIVATE='+s.d)"
   ```
   - 비밀키는 비밀번호 관리자에 보관. **키를 바꾸면 기존 구독이 모두 무효**가 되므로(사용자가 다시 [알림 켜기]) 함부로 바꾸지 않는다.
2. **함수 시크릿** (대시보드 Edge Functions → Secrets, 또는 아래 명령. 값은 직접 입력):
   ```powershell
   pnpm exec supabase secrets set --project-ref <ref> VAPID_PUBLIC_KEY=<공개키> VAPID_PRIVATE_KEY=<비밀키> VAPID_SUBJECT=mailto:<운영 연락 메일> DISPATCH_SECRET=<임의의 긴 값>
   ```
   - `DISPATCH_SECRET`은 32자 이상 무작위 값(예: 비밀번호 관리자 생성). `PUSH_ALLOW_HTTP_ENDPOINTS`는 **넣지 않는다**(로컬 테스트 전용).
3. **Vault** (대시보드 SQL Editor에서 한 번. 같은 이름이 이미 있으면 `vault.update_secret`):
   ```sql
   select vault.create_secret('https://<ref>.supabase.co/functions/v1/dispatch_notifications', 'moa_dispatch_url');
   select vault.create_secret('<2의 DISPATCH_SECRET과 같은 값>', 'moa_dispatch_secret');
   ```
4. **Vercel** Preview(dev) 환경변수 `EXPO_PUBLIC_VAPID_PUBLIC_KEY` = 1의 공개키 → dev 재배포.
5. 확인: SQL Editor `select status_code, content, created from net._http_response order by created desc limit 3;` → 1분마다 200과 `{"reminders":…}`. 401이면 2·3의 비밀값 불일치, 500 `SERVER_MISCONFIGURED`면 2의 시크릿 누락. 함수 로그 `{"fn":"dispatch_notifications",…}`(구독 주소는 남기지 않고 호스트만).
6. 마이그레이션이 pg_cron·pg_net 확장을 켠다. 대시보드 Integrations → Cron에서 `moa-dispatch-notifications`(매분)가 보이면 정상.

## 7. GitHub 설정 (저장소 관리자)

**Actions secrets** (Settings → Secrets and variables → Actions → New repository secret) — CI가 dev에서 스테이징 마이그레이션·Edge Function을 적용할 때 쓴다:

| 이름 | 값 | 얻는 곳 |
| --- | --- | --- |
| `STAGING_PROJECT_REF` | `<ref>` | Supabase 프로젝트 URL·Settings |
| `STAGING_DB_PASSWORD` | 스테이징 DB 비밀번호 | 1장 1번에서 정한 값 (Settings → Database에서 재설정 가능) |
| `SUPABASE_ACCESS_TOKEN` | 개인 액세스 토큰 | supabase.com → Account → Access Tokens |

**권장 브랜치 설정**
- Settings → General → **Default branch = `dev`** (새 PR의 기본 대상이 dev가 된다).
- Settings → Branches(또는 Rulesets): **dev·main 모두 PR 필수 + 상태 검사 필수** (`App (lint · typecheck · test · web build)`, `DB (migrations · pgTAP)`). main은 dev에서 오는 PR만 받는 것을 원칙으로 한다.
