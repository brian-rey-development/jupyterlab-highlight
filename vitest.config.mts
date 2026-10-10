import { defineConfig } from 'vitest/config';

const COVERAGE_FLOOR = {
  lines: 90,
  branches: 85,
  functions: 90,
  statements: 90
};

const LAB_FLOOR = { lines: 60, branches: 55 };

const TEST_TIMEOUT_MS = 30000;

export default defineConfig({
  test: {
    globals: true,
    testTimeout: TEST_TIMEOUT_MS,
    projects: [
      {
        extends: true,
        test: {
          name: 'core',
          include: ['src/core/**/__tests__/**/*.spec.ts'],
          environment: 'node'
        }
      },
      {
        extends: true,
        test: {
          name: 'dom',
          include: [
            'src/dom/**/__tests__/**/*.spec.ts',
            'src/lab/**/__tests__/**/*.spec.ts'
          ],
          environment: 'jsdom',
          setupFiles: ['src/lab/__tests__/setup.ts']
        }
      }
    ],
    coverage: {
      provider: 'v8',
      include: ['src/core/**/*.ts', 'src/dom/**/*.ts', 'src/lab/**/*.{ts,tsx}'],
      exclude: ['src/**/__tests__/**'],
      reporter: ['text', 'lcov'],
      thresholds: {
        'src/core/**/*.ts': COVERAGE_FLOOR,
        'src/dom/**/*.ts': COVERAGE_FLOOR,
        'src/lab/**/*.{ts,tsx}': LAB_FLOOR
      }
    }
  }
});
