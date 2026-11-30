# 모아 (가칭)

여러 SNS에서 저장한 게시물을 한곳에 모으고, 찾고, 필요한 날 알림 받고, 함께 고르는 앱.

- 요구사항: [docs/PRD.md](docs/PRD.md)
- 웹 MVP 범위 조정: [docs/web-mvp.md](docs/web-mvp.md)

**현재 단계: 웹 MVP(PWA).** 소스 하나(Expo Router)로 웹을 먼저 출시하고, 이후 같은 소스로 Android → iOS 앱을 낸다.

## 구조
```
apps/app/        Expo Router 앱 — 웹·Android·iOS 단일 코드베이스
  src/app/       화면(라우트). (tabs)/ 하단 탭 4개, share.tsx = PWA 공유 대상
  public/        웹 정적 파일 (manifest.webmanifest, sw.js, icons)
supabase/        config, migrations, functions(Edge), tests(pgTAP)
e2e/             E2E 테스트
docs/            PRD.md, web-mvp.md
```

## 개발 환경 준비
| 필요 | 용도 |
| --- | --- |
| Node 24, pnpm (`npm i -g pnpm`) | 공통 |
| Docker Desktop | 로컬 Supabase (`pnpm db:start`) |
| Vercel 계정 | 웹 배포 |
| (보류) Expo 계정, Google Play Console, Apple Developer | 네이티브 앱 단계 |

```bash
pnpm install
cp supabase/.env.example supabase/.env         # 카카오·Google OAuth 키 (AUTH-01)
pnpm db:start                                  # 출력된 API URL / anon key 확인
cp apps/app/.env.example apps/app/.env         # 값 채우기
pnpm db:types                                  # 스키마 변경 후 TS 타입 재생성
pnpm dev                                       # 웹 개발 서버 (브라우저에서 열림)
```

PWA 공유 대상은 **HTTPS + 설치된 PWA**에서만 동작하므로, Android 실기기 확인은 배포된 미리보기 URL에서 한다.

## 검사·빌드
```bash
pnpm lint && pnpm typecheck && pnpm test
pnpm --filter @moa/app build:web               # → apps/app/dist (정적 사이트)
pnpm db:test
```
