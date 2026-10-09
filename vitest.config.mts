import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/__tests__/**/*.spec.ts'],
    environment: 'node',
    globals: true,
    testTimeout: 300000,
    coverage: {
      provider: 'v8',
      include: ['src/core/**/*.ts', 'src/dom/**/*.ts'],
      exclude: ['src/**/__tests__/**'],
      reporter: ['text', 'lcov'],
      thresholds: { lines: 90, branches: 85, functions: 90, statements: 90 }
    }
  }
});
