#!/usr/bin/env bash
# Vercel "Ignored Build Step" (vercel.json ignoreCommand). exit 0 = 빌드 건너뜀, exit 1 = 빌드.
#
# Vercel 프로젝트 2개가 같은 저장소를 본다 (docs/deploy-staging.md 0장):
#   - dugodugo-dev  : Production 브랜치(Branch Tracking) = dev  → 스테이징
#   - dugodugo-prod : Production 브랜치(Branch Tracking) = main → 운영
# 각 프로젝트는 **자기 Production 브랜치만** 빌드한다. 어느 브랜치를 빌드할지는 Vercel 화면
# Settings → Environments → Production → Branch Tracking 한 곳에서 정한다(이 파일에 브랜치 이름을 적지 않는다).
# 그 외(다른 프로젝트의 브랜치, 기능 브랜치, PR 미리보기)는 Preview 배포라 건너뛴다 — CI만 돈다.
# 환경변수(EXPO_PUBLIC_*)도 두 프로젝트 모두 Production 칸 하나만 쓴다.

env_name="${VERCEL_ENV:-}"
ref="${VERCEL_GIT_COMMIT_REF:-}"

if [ "$env_name" = "production" ]; then
  echo "Vercel: Production 배포('$ref' 브랜치) → 빌드"
  exit 1
fi
echo "Vercel: '$ref' 브랜치는 이 프로젝트의 Production 브랜치가 아님(VERCEL_ENV='${env_name:-없음}') → 빌드 건너뜀"
exit 0
