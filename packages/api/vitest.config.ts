import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@giftflow/agent': resolve(__dirname, '../agent/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    passWithNoTests: true,
    include: ['src/**/*.test.ts'],
    env: { LOG_LEVEL: 'silent' },
  },
});
