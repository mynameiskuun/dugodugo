# 운영 배포 (main 브랜치 → Supabase 운영 + Vercel Production)

> 스테이징(`docs/deploy-staging.md`)과 같은 구성을 **운영용으로 한 벌 더** 만든다. 절차가 같은 곳은 스테이징 문서의 장을 가리키고, 여기에는 **운영에서 다른 점**만 적는다.
> 콘솔 작업은 모두 계정 보유자가 한다. 키·비밀번호는 콘솔과 비밀번호 관리자에만 두고, 채팅·파일·커밋에 남기지 않는다.

```
기기 브라우저 ──https──▶ Vercel Production (main, 운영 도메인)
     │                         └ EXPO_PUBLIC_SUPABASE_URL = https://<prod-ref>.supabase.co
     └──https──▶ Supabase 운영 (DB·Auth·Storage·Edge Functions)
                   └ OAuth 콜백: https://<prod-ref>.supabase.co/auth/v1/callback ◀── 카카오·Google 운영 앱
```

`<prod-ref>` = 운영 Supabase 프로젝트 ID, `<도메인>` = 운영 웹 주소(예: `https://moa.example`, 도메인이 없으면 Vercel이 준 `https://<project>.vercel.app`).

## 0. 코드 쪽 준비 (완료, `feat/prod-ready`)

| 항목 | 내용 |
| --- | --- |
| 배포 스위치 | `scripts/vercel-ignore-build.sh` — **2026-12-03부터 "이 프로젝트의 Production 배포만 빌드"**(`VERCEL_ENV=production`). Vercel 프로젝트를 스테이징(dugodugo-dev, Production 브랜치 dev)·운영(dugodugo-prod, Production 브랜치 main)으로 나눴다(`deploy-staging.md` 0장). 운영 프로젝트에 Production 환경변수가 없으면 `apps/app/scripts/check-web-env.mjs`가 빌드를 멈추므로, 아래 4장 전에는 main에 merge돼도 **배포되지 않는다**(Vercel에 실패한 빌드로 표시) |
| 운영 CI | `.github/workflows/ci.yml` `prod-db` job: main push → 앱·DB 테스트 통과 → GitHub Environment `production` → 운영에 마이그레이션(seed 제외)·Edge Function 배포. secrets가 없으면 건너뜀 |
| 약관 화면 | `/privacy`, `/terms` — 로그인 없이 열림. 로그인 화면 아래·마이페이지 맨 아래에 링크. **본문의 `[운영자 이름]`·`[문의 이메일]`·`[시행일]`을 채워야 한다**(`apps/app/src/features/legal/legal-docs.ts` 맨 위 상수 3개) |

## 1. 먼저 정할 것

1. **서비스명** — **두고두고(Dugodugo)로 확정**(2026-12-03, 앱·PWA 반영 완료 `web-mvp.md` 2-16). 카카오·Google 앱 이름과 동의 화면에 같은 이름을 쓴다. 도메인(`dugodugo.com`·`.app` 등)과 상표(KIPRIS 9·42류)는 계정 보유자가 확인.
2. **운영 도메인** — 처음엔 `*.vercel.app`으로도 되지만, 나중에 바꾸면 2·3·5장의 주소를 모두 다시 넣어야 한다. 가능하면 먼저 사서 연결한다.
3. **약관 자리표시 3개 채우기**(0장) → dev → main 배포. 카카오·Google 콘솔에 넣을 URL이 `<도메인>/privacy`, `<도메인>/terms`다.

## 2. Supabase 운영 프로젝트

스테이징 1장과 같고, 다른 점만:

| 단계 | 운영에서 |
| --- | --- |
| 프로젝트 | 이름 `moa-prod`, 리전 **Northeast Asia (Seoul)**. DB 비밀번호는 비밀번호 관리자에 |
| 요금제 | **Pro 권장** — Free는 한동안 요청이 없으면 일시정지되고, 백업으로 복구할 수 없다(Pro는 일일 백업 보관). 계정 삭제 후 백업 보존 기간은 개인정보처리방침 3장과 맞아야 한다 |
| 첫 마이그레이션 | 로컬에서 `supabase link --project-ref <prod-ref>` → `supabase db push` (**`--include-seed` 금지**, `config push` 금지). 이후에는 main merge 때 CI가 적용(5장). ⚠️ 이 PC는 스테이징에 link 돼 있다 — 운영 작업 후 `supabase link --project-ref <스테이징 ref>`로 되돌리고, `supabase/.temp/rest-version` 문제(handover 5장)도 확인 |
| 키 | Publishable key만 Vercel에. Secret key는 어디에도 넣지 않는다 |
| Edge Function | 첫 배포는 `supabase functions deploy --project-ref <prod-ref> --use-api` (이후 CI). `fetch_open_metadata`·`dispatch_notifications`·`delete_account` 3개 |

**Auth 설정 (대시보드 Authentication)**
- Sign In / Providers
  - 기본 **Kakao: Disabled**, `custom:kakao`는 3장에서 스크립트로 등록.
  - **Google: Enable**, 운영 Client ID·Secret.
  - **Email: Disabled 권장** — 앱은 OAuth만 쓴다. 켜 두면 공개 키만으로 이메일·비밀번호 가입이 가능하다.
- URL Configuration
  - Site URL = `<도메인>`
  - Redirect URLs = `<도메인>/**` (도메인을 둘 이상 쓰면 각각)

**웹 푸시** — 스테이징 6-1과 같은 절차를 운영 프로젝트에:
1. **운영 전용 VAPID 키쌍을 새로 만든다**(스테이징 키 재사용 금지). 바꾸면 모든 구독이 무효가 되므로 처음부터 운영 키로.
2. 함수 시크릿: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:<운영 연락 메일>`, `DISPATCH_SECRET`(32자 이상 새 값). `PUSH_ALLOW_HTTP_ENDPOINTS`는 넣지 않는다.
3. Vault: `moa_dispatch_url` = `https://<prod-ref>.supabase.co/functions/v1/dispatch_notifications`, `moa_dispatch_secret` = 2와 같은 값.
4. 확인: Integrations → Cron에 `moa-dispatch-notifications`, `net._http_response`에 매분 200.

## 3. OAuth — 운영용 앱을 따로 만든다

스테이징 앱에 운영 주소를 섞지 않는다(키가 새거나 설정을 바꿀 때 서로 영향이 없게).

### 카카오 (developers.kakao.com) — 새 애플리케이션
1. 앱 이름(서비스명)·아이콘 등록. 카카오 로그인 **활성화**, **OpenID Connect 활성화**.
2. 플랫폼 → **Web 사이트 도메인**에 `<도메인>`.
3. Redirect URI: `https://<prod-ref>.supabase.co/auth/v1/callback`.
4. 보안 → Client Secret 발급·활성화.
5. 동의항목: **닉네임·프로필 사진만**(이메일 설정 금지 — 스테이징 2장 KOE205 설명). 개인정보처리방침 URL `<도메인>/privacy`.
6. `custom:kakao` 등록 — 스테이징 2장 6번 명령을 **운영 값**으로(`SUPABASE_URL=https://<prod-ref>.supabase.co`, 운영 Secret key, 운영 앱의 REST API 키·Client Secret) 실행 → `pnpm kakao:oidc`. 끝나면 창 닫기.

### Google (console.cloud.google.com) — 새 프로젝트(또는 새 OAuth 클라이언트)
1. OAuth 동의 화면(Google Auth Platform → 브랜딩)
   - 앱 이름, 지원 이메일, 로고(선택), 앱 홈페이지 `<도메인>`, 개인정보처리방침 `<도메인>/privacy`, 서비스 약관 `<도메인>/terms`, 승인된 도메인(운영 도메인).
2. 클라이언트 → 웹 애플리케이션 → 승인된 리디렉션 URI `https://<prod-ref>.supabase.co/auth/v1/callback` → Client ID·Secret을 Supabase Google 공급자에.
3. 대상(Audience) → **게시 상태를 "프로덕션"으로**. Testing 상태로 두면 테스트 사용자 목록에 있는 계정만 로그인된다.
   - 쓰는 범위는 기본(openid·email·profile)이라 민감 범위 심사는 없다. 로고를 넣으면 브랜딩 확인을 거칠 수 있다(며칠).
4. (선택) 로그인 화면에 "<prod-ref>.supabase.co(으)로 이동"이 보이는 게 싫으면 Supabase 커스텀 도메인(유료 애드온)을 붙이고 콜백 URI를 그 주소로.

## 4. Vercel

| 단계 | 내용 |
| --- | --- |
| 요금제 | Hobby는 **비상업 용도만**. 수익화(광고·유료)를 할 거면 Pro |
| 프로젝트 | 같은 저장소로 **dugodugo-prod** 프로젝트(스테이징 dugodugo-dev와 별도). 빌드 설정은 같은 `vercel.json` |
| 환경변수 | dugodugo-prod → Settings → Environment Variables, 환경 **Production**만 선택: `EXPO_PUBLIC_SUPABASE_URL`(`https://<prod-ref>.supabase.co`), `EXPO_PUBLIC_SUPABASE_ANON_KEY`(운영 Publishable key), `EXPO_PUBLIC_VAPID_PUBLIC_KEY`(운영 공개키), `ENABLE_EXPERIMENTAL_COREPACK=1`. 스테이징 값은 dugodugo-dev 프로젝트에만 |
| 도메인 | Settings → Domains → 운영 도메인 추가 → 도메인 업체에서 Vercel이 알려 주는 DNS 레코드 설정. `www`와 맨 도메인 중 하나로 리디렉트 |
| 브랜치 | Settings → **Environments → Production → Branch Tracking = `main`**. 다른 브랜치면 main이 Preview로 빌드돼 배포 스위치가 건너뛰고, Production 변수도 못 받는다. 확인: 배포 상세의 Environment가 `Production`, 빌드 로그 첫 줄 `Vercel: Production 배포('main' 브랜치) → 빌드` |
| 보호 | Deployment Protection이 **Production에는 걸리지 않게**(기본값은 Preview만) |

## 5. GitHub

1. Settings → **Environments → New environment `production`**
   - **Environment secrets**: `PROD_PROJECT_REF`(<prod-ref>), `PROD_DB_PASSWORD`(운영 DB 비밀번호), `SUPABASE_ACCESS_TOKEN`(저장소 secret에 이미 있으면 생략 가능 — 같은 Supabase 계정이면 같은 토큰)
   - **Required reviewers**에 본인 지정(권장): main merge 후 Actions에서 [Review deployments] → 승인해야 운영 마이그레이션이 돈다.
   - Deployment branches: `main`만.
2. Branches/Rulesets: main은 PR 필수 + 상태 검사(`App …`, `DB …`) 필수 (스테이징 7장과 같음).

## 6. 첫 운영 배포 순서

1. 1장 결정 → 약관 자리표시 채우기 → dev에서 확인.
2. 2장 Supabase 운영 → 3장 카카오·Google → 4장 Vercel → 5장 GitHub.
3. dev → main PR merge → Actions `prod-db` 승인 → Vercel Production 빌드.
4. 확인:

| 확인 | 방법 |
| --- | --- |
| 앱 로드 | `<도메인>` → 로그인 화면, 개발용 테스트 계정 상자가 **없어야** 함 |
| 약관 | 로그아웃 상태에서 `<도메인>/privacy`·`/terms` 직접 열기, 자리표시 `[ ]`가 남아 있지 않은지 |
| 로그인 | 휴대폰에서 카카오·Google 각각(Google은 테스트 사용자가 아닌 계정으로) → 프로필 입력 → 보관함. 오류 대응은 스테이징 5장 표 |
| 동적 경로·SW | 상세 화면 새로고침, `curl -I <도메인>/sw.js` → `Cache-Control: no-cache` |
| 푸시 | 알림 켜기 → 1분 뒤 예정 알림 수신, `net._http_response` 200 |
| 계정 삭제 | 테스트 계정으로 삭제 → Authentication → Users에서 사라졌는지 |

## 7. 이후 운영

- 기능 → dev(스테이징 자동 적용·확인) → main PR(운영 승인 후 적용). **운영에서 직접 SQL로 스키마를 바꾸지 않는다** — 다음 `db push`와 어긋난다.
- 마이그레이션은 되돌리기(down)가 없다. 위험한 변경은 스테이징에서 먼저 확인하고, Pro 백업(또는 PITR)으로 복구 범위를 알아 둔다.
- 운영 DB의 실제 사용자 데이터는 조회도 최소한으로. 지표는 개인을 식별하지 않는 집계 쿼리로.
