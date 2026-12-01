import { defineConfig } from 'vitest/config';

const TEST_DB = process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/peoplecore_test';

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 120000,
    globalSetup: './tests/globalSetup.ts',
    env: { DATABASE_URL: TEST_DB, JWT_SECRET: 'test-secret-for-peoplecore-tests-at-least-32-characters', NODE_ENV: 'test', TZ: 'Asia/Kolkata', UPLOAD_DIR: './uploads-test' },
  },
});
