// 성능 측정 (SEARCH-04 등). 로컬 Supabase 필요, 대량 데이터를 넣으므로 다른 통합 테스트와 섞지 않고 한 번에 하나씩 돈다.
// 실행: pnpm db:start 후 pnpm --filter @moa/app test:perf
/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo/node',
  testMatch: ['**/__perf__/**/*.perf.test.ts'],
  testTimeout: 60000,
  maxWorkers: 1,
};
