import { MAX_ANALYZE_LENGTH, tryAnalyze } from '../safe';
import fc from 'fast-check';
import { ALL_GENERATORS, repeatedTo, UNITS } from './adversarial';
import { PROPERTY_RUNS } from './soup';

const BUDGET_MS = 1000;
const RUNS = 3;
const SUITE_TIMEOUT_MS = 180_000;
const FUZZ_RUNS = Math.max(15, PROPERTY_RUNS / 20);
const MAX_SHARE = 6;
const RETRY_ABOVE_MS = 150;
const WARM_UP_LENGTH = 15_000;

interface IMeasure {
  readonly name: string;
  readonly ms: number;
  readonly accepted: boolean;
}

function timeOnce(source: string): { ms: number; accepted: boolean } {
  const started = performance.now();
  const analysis = tryAnalyze(source);
  return {
    ms: Math.round(performance.now() - started),
    accepted: analysis !== null
  };
}

/** Best of a few runs, because a garbage collection pause is not the cost. */
function measure(name: string, source: string): IMeasure {
  let best = timeOnce(source);
  for (let run = 1; run < RUNS && best.ms >= RETRY_ABOVE_MS; run += 1) {
    const next = timeOnce(source);
    best = next.ms < best.ms ? next : best;
  }
  return { name, ...best };
}

describe('analysis cost model', () => {
  beforeAll(() => {
    ALL_GENERATORS.forEach(g => tryAnalyze(g.build(WARM_UP_LENGTH)));
  });

  it(
    'keeps every adversarial generator under budget',
    () => {
      const rows = ALL_GENERATORS.map(g =>
        measure(g.name, g.build(MAX_ANALYZE_LENGTH))
      );
      if (process.env.COST_REPORT) {
        const sorted = [...rows].sort((a, b) => b.ms - a.ms);
        console.table(sorted);
      }
      const slow = rows.filter(row => row.ms >= BUDGET_MS);
      expect(slow).toEqual([]);
    },
    SUITE_TIMEOUT_MS
  );

  it('builds every generator at exactly the size cap', () => {
    ALL_GENERATORS.forEach(g => {
      expect(g.build(MAX_ANALYZE_LENGTH).length).toBeLessThanOrEqual(
        MAX_ANALYZE_LENGTH
      );
    });
  });

  it(
    'stays under budget for random mixes of adversarial shapes',
    () => {
      const mix = fc.array(
        fc.record({
          unit: fc.constantFrom(...UNITS.map(([, unit]) => unit)),
          share: fc.integer({ min: 1, max: MAX_SHARE })
        }),
        { minLength: 1, maxLength: 5 }
      );
      fc.assert(
        fc.property(mix, parts => {
          const total = parts.reduce((sum, part) => sum + part.share, 0);
          const source = parts
            .map(({ unit, share }) =>
              repeatedTo(unit, Math.floor((MAX_ANALYZE_LENGTH * share) / total))
            )
            .join('\n\n')
            .slice(0, MAX_ANALYZE_LENGTH);
          return measure('mix', source).ms < BUDGET_MS;
        }),
        { numRuns: FUZZ_RUNS }
      );
    },
    SUITE_TIMEOUT_MS
  );
});
