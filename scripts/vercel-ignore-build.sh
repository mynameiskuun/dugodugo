#!/usr/bin/env bash
# Vercel "Ignored Build Step" (vercel.json ignoreCommand). exit 0 = 빌드 건너뜀, exit 1 = 빌드.
#
# 브랜치 흐름: 기능 브랜치 → dev(스테이징 확인) → main(운영).
#   - dev  : 스테이징 배포 (Supabase 스테이징, 실제 카카오·Google 로그인 테스트)
#   - main : 운영 Supabase 프로젝트와 Vercel Production 환경변수를 준비한 뒤 아래 목록에 추가해 켠다
#   - 그 외 기능 브랜치 : 배포하지 않는다 (CI만 돈다)
DEPLOY_BRANCHES="dev"

ref="${VERCEL_GIT_COMMIT_REF:-}"
for b in $DEPLOY_BRANCHES; do
  if [ "$ref" = "$b" ]; then
    echo "Vercel: '$ref' 브랜치 → 빌드"
    exit 1
  fi
done
echo "Vercel: '$ref' 브랜치는 배포 대상이 아님 (대상: $DEPLOY_BRANCHES) → 빌드 건너뜀"
exit 0
