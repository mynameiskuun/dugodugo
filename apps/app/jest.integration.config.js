// 로컬 Supabase가 필요한 통합 테스트 (pnpm db:start 후 pnpm test:integration). pnpm test 에는 포함되지 않는다.
/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo/node',
  testMatch: ['**/__integration__/**/*.int.test.ts'],
  testTimeout: 30000,
};
