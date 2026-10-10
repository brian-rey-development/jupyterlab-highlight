import { defineConfig } from 'vitest/config';

const COVERAGE_FLOOR = {
  lines: 90,
  branches: 85,
  functions: 90,
  statements: 90
};

export default defineConfig({
  test: {
    include: ['src/**/__tests__/**/*.spec.ts'],
    environment: 'node',
    globals: true,
    testTimeout: 300000,
    coverage: {
      provider: 'v8',
      include: ['src/core/**/*.ts', 'src/dom/**/*.ts', 'src/lab/**/*.{ts,tsx}'],
      exclude: ['src/**/__tests__/**'],
      reporter: ['text', 'lcov'],
      thresholds: {
        'src/core/**/*.ts': COVERAGE_FLOOR,
        'src/dom/**/*.ts': COVERAGE_FLOOR
      }
    }
  }
});
