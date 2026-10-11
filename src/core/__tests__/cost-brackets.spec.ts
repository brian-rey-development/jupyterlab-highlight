import { isTooCostly } from '../cost';
import { MAX_ANALYZE_LENGTH, tryAnalyze } from '../safe';

const MAX_MS = 1000;

describe('bracket cost', () => {
  const cases: Array<[string, string]> = [
    ['unclosed opener over many lines', '[x\n' + 'w\n'.repeat(24_000)],
    [
      'stray closers after a long run',
      '[\n' + 'w\n'.repeat(20_000) + ']\n'.repeat(2_900)
    ]
  ];
  it.each(cases)('refuses %s', (_name, source) => {
    expect(source.length).toBeLessThanOrEqual(MAX_ANALYZE_LENGTH);
    expect(isTooCostly(source)).toBe(true);
  });

  it('keeps ordinary links and a late opener cheap', () => {
    const source = 'word '.repeat(5_000) + '[a](b) [c\nd](e) [late\n';
    expect(isTooCostly(source)).toBe(false);
    const started = performance.now();
    expect(tryAnalyze(source)).not.toBeNull();
    expect(performance.now() - started).toBeLessThan(MAX_MS);
  });
});
