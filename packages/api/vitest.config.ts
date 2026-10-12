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
    exclude: ['**/node_modules/**', '**/dist/**', 'src/**/*.rules.test.ts'],
    env: { LOG_LEVEL: 'silent' },
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary'],
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.test.ts',
        'src/**/__tests__/**',
        'src/**/*.d.ts',
        'src/types/**',
        'src/db/**',
        'src/server.ts',
        'src/repos/firestoreRepo.ts',
      ],
      thresholds: {
        lines: 84,
        functions: 78,
        branches: 60,
        statements: 84,
      },
    },
  },
});
