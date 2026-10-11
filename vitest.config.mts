import { configDefaults, defineConfig } from 'vitest/config';

const COVERAGE_FLOOR = {
  lines: 90,
  branches: 85,
  functions: 90,
  statements: 90
};

const LAB_FLOOR = { lines: 85, branches: 83, functions: 85 };

const LAB_FILE_FLOOR = { perFile: true, lines: 60, functions: 60 };
const LAB_TESTABLE =
  'src/lab/!(plugin|extension|extension-parts|signals|icons|styles).{ts,tsx}';

const TEST_TIMEOUT_MS = 30000;

// v8 instrumentation slows the synchronous parser by orders of magnitude, so
// wall clock budgets are meaningless under coverage. The timing harness runs
// in its own CI step and in any run without --coverage.
const COVERAGE_RUN = process.argv.some(arg => arg.startsWith('--coverage'));
const TIMING_SPEC_FILES = [
  'src/core/__tests__/cost.spec.ts',
  'src/core/__tests__/cost-acceptance.spec.ts',
  'src/core/__tests__/batch.spec.ts',
  'src/core/__tests__/math.spec.ts',
  'src/core/__tests__/hardening.spec.ts'
];
const TIMING_SPECS = COVERAGE_RUN ? TIMING_SPEC_FILES : [];

export default defineConfig({
  test: {
    globals: true,
    testTimeout: TEST_TIMEOUT_MS,
    hookTimeout: TEST_TIMEOUT_MS,
    projects: [
      {
        extends: true,
        test: {
          name: 'core',
          include: ['src/core/**/__tests__/**/*.spec.ts'],
          exclude: [...configDefaults.exclude, ...TIMING_SPECS],
          environment: 'node'
        }
      },
      {
        extends: true,
        test: {
          name: 'jsdom',
          include: [
            'src/dom/**/__tests__/**/*.spec.ts',
            'src/lab/**/__tests__/**/*.spec.ts'
          ],
          environment: 'jsdom',
          setupFiles: ['src/test-setup.ts']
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
        'src/lab/**/*.{ts,tsx}': LAB_FLOOR,
        [LAB_TESTABLE]: LAB_FILE_FLOOR
      }
    }
  }
});
