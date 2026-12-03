# 두고두고 (Dugodugo)

> 2026-12-03 서비스명 확정(이전 가칭 "모아"). 저장소·패키지(`@moa/app`)·기기 저장 키(`moa.*`)·인프라 이름은 그대로 둔다 — `docs/web-mvp.md` 2-16.

SNS 저장 게시물 통합 보관·공유 앱. **요구사항의 원본은 `docs/PRD.md`**, 웹 MVP에서 달라지는 점은 **`docs/web-mvp.md`** — 작업 전에 해당 요구사항 ID 섹션과 함께 읽는다.

## 현재 목표: 웹 MVP (시장 반응 확인)
- **소스 1벌**: `apps/app` 하나(Expo Router)가 웹·Android·iOS를 모두 만든다. 지금은 **웹(PWA)만 출시 대상**.
- 각 마일스톤의 완료 기준은 **웹(모바일 브라우저 + Android PWA) 기준**으로 판정. 네이티브 전용 항목은 `docs/web-mvp.md`의 대체안을 따른다.
- 네이티브는 보류지만 막지 않는다: 플랫폼 차이는 `*.web.tsx` / `*.native.tsx`(또는 기본 파일) 분기, 네이티브 모듈은 `modules/*`에 둔다. 공통 로직은 플랫폼 무관 TS로.
- 웹 번들에 네이티브 전용 모듈(expo-sqlite 등)이 들어가지 않게 `.web.ts` 분기를 쓴다 (예: `src/lib/supabase/auth-storage*.ts`).

## 작업 규칙 (PRD에서 발췌)
- PRD 4장 **절대 원칙(RULE-01~08)** 이 모든 요구사항보다 우선. 충돌 시 구현을 멈추고 PRD 15장 오픈 이슈에 기록.
  - 서버는 폐쇄형 SNS(Instagram, Threads, Facebook, TikTok, X, LinkedIn)에 요청하지 않는다. 웹에서도 서버 프록시로 우회 금지.
  - oEmbed 응답은 표시 전용. 기기(브라우저) 미리보기 썸네일은 서버로 보내지 않는다. OCR은 기기(브라우저)에서. AI 요약·분류 없음.
- 요구사항 ID(`SHARE-01` 등)를 커밋 메시지·테스트 이름에 사용. 수용 기준(AC)을 만족하는 테스트를 함께 작성.
- 구현 대상은 P0. 마일스톤 순서는 PRD 14장(M0~M9).
- 권한은 서버 RLS로 강제. 클라이언트 숨김만으로 처리하지 않는다.
- 새 테이블·함수는 같은 마이그레이션에서 `grant`를 명시한다 (Supabase 새 기본값: 자동 권한 없음, 로컬도 동일하게 맞춤). `supabase/tests/008_table_grants.test.sql`도 함께 갱신.

## 브랜치 규칙 (상세: `docs/deploy-staging.md` 0장)
- 흐름: **`dev`에서 기능 브랜치(`feat/…`, `fix/…`, `chore/…`) 생성 → PR로 `dev` merge → 스테이징에서 확인 → `dev`→`main` PR로 최종 merge**.
- 작업 시작 시 최신 `origin/dev`에서 분기한다. `dev`·`main`에 직접 커밋·push하지 않는다. PR 대상은 기본 `dev`.
- 테스트용 설정값(Vercel Preview 환경변수, Supabase 스테이징 Site URL·Redirect URLs, GitHub secrets)은 모두 `dev` 기준. Vercel은 프로젝트 2개(dugodugo-dev = `dev` 스테이징, dugodugo-prod = `main` 운영)가 각자 Production 브랜치만 배포(`scripts/vercel-ignore-build.sh`, 브랜치는 Vercel Branch Tracking에서), CI는 `dev` push 시 스테이징, `main` push 시 GitHub Environment `production` 승인 후 운영에 마이그레이션 적용. 운영 설정은 `docs/deploy-production.md`.

## 테스트 규칙 (상세: `docs/testing.md`)
- 기대값은 PRD의 AC·표에서 가져온다. 구현을 보고 기대값을 만들지 않는다.
- 경계값·실패 경로·부정 테스트(권한 거부, RULE 위반 차단) 필수. 호출 여부가 아니라 결과 상태를 단언.
- DB·RLS·RPC는 모킹 금지 — 로컬 Supabase(pgTAP/실제 클라이언트)로 검증.
- 실패하는 테스트를 skip·삭제·기대값 변경으로 통과시키지 않는다.
- 기능 단위 완료 시 `test-reviewer` 에이전트로 AC 대조 리뷰. DB 변경 시 `pnpm db:test` 별도 실행 (Stop 훅은 lint·typecheck·test만).

## 학습 노트 규칙 (상세: `docs/learning.md`)
- 사용자는 **Spring Boot 기반 백엔드 개발자**다. Supabase·React·TypeScript·Expo·PWA·Vercel 등은 익숙하지 않을 수 있다.
- **모든 작업 건에서** 요구사항 구현에 쓴 기술·기능의 플로우, 코드를 직관적으로 읽는 데 필요한 기반 지식을 `docs/learning.md`에 추가·갱신한다. 가능하면 Spring 대응 개념으로 설명하고, 코드 위치(`파일:줄` 또는 파일 경로)를 남긴다.
- 문서 끝의 **"추후 학습 필요"** 목록에 앞으로 개발·운영에 필요한 기술·지식을 쌓는다. 이미 있는 항목은 중복 추가하지 말고 보강한다.
- 작업을 마칠 때 보고에 학습 노트에서 무엇을 추가했는지 한 줄로 알린다.

## 확정된 기술 결정 (2026-11-26)
| 영역 | 결정 |
| --- | --- |
| **출시 순서** | **① 웹 MVP(PWA)** → ② Android(Play Store) → ③ iOS(Apple Developer 가입 후) |
| 앱 | Expo SDK 58 + expo-router 단일 코드베이스 (`apps/app/src/app`), TypeScript. 웹은 `output: static`(SSG) |
| 웹 탭 | 네이티브는 `NativeTabs`(`app-tabs.tsx`), 웹은 `expo-router/ui` 탭(`app-tabs.web.tsx`). 탭 정의는 `components/tabs.ts` 공용 |
| 웹 수집 | PWA Web Share Target(Android Chrome, `/share` 라우트) + 링크 붙여넣기 + 스크린샷 파일 업로드 |
| 웹 알림 | 웹 푸시(VAPID, `public/sw.js`) + 푸시 불가 사용자는 이메일 |
| 웹 호스팅 | Vercel (정적 `dist/` 배포) |
| 백엔드 | Supabase 클라우드 (운영·스테이징). 웹·앱이 같은 스키마·API 사용 |
| 로컬 개발 | Docker + Supabase CLI 로컬 스택 (`pnpm db:start`) |
| 네이티브 빌드(보류) | EAS Build. Android: development·preview = APK, production = AAB, minSdk 29 |
| 상태 | Zustand + React Query. 오프라인 대기열(`lib/offline-queue`): 네이티브 expo-sqlite kv-store / 웹 IndexedDB + 서비스 워커 앱 셸 캐시 (M2 구현, `docs/web-mvp.md` 2-1) |
| 테스트 | Jest(jest-expo), pgTAP(`supabase/tests`), E2E는 웹 기준 Playwright 검토(M2) — 네이티브는 Maestro |
| 패키지 | pnpm workspace (`node-linker=hoisted`), 의존성 빌드 스크립트는 `pnpm-workspace.yaml`의 `allowBuilds`로만 허용 |
| 분석·관측 | **웹 MVP에서는 넣지 않음**(2026-12-02 결정: PostHog·Sentry·발송 실패율 대시보드 제외, 지표는 DB 쿼리). 필요해지면 PostHog, Sentry |
| 검색 | `pg_trgm`으로 시작, `pg_bigm` 전환은 M6에서 결정 |

## 명령어
```bash
pnpm install
pnpm dev                                    # 웹 개발 서버
pnpm lint && pnpm typecheck && pnpm test   # 완료 전 반드시 실행
pnpm --filter @moa/app build:web            # 웹 정적 빌드 → apps/app/dist
pnpm db:start | db:reset | db:test | db:types
cd apps/app && npx expo install <pkg>       # 앱 의존성은 항상 expo install로 (SDK 호환 버전)
```
환경별(웹·Windows/Android·Mac/iOS) 빌드·확인 명령은 **`docs/build-commands.md`** 참고. 스테이징(Supabase 스테이징 + Vercel Preview, 실제 OAuth) 설정은 **`docs/deploy-staging.md`**, 운영은 **`docs/deploy-production.md`**.
Expo API는 SDK마다 바뀐다 — `apps/app/AGENTS.md` 참고, 기억이 아니라 버전별 문서를 확인할 것.
