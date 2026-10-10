import { analyze } from '../analyze';
import { MAX_ANALYZE_LENGTH, tryAnalyze } from '../safe';

const NESTED_QUOTES = '>'.repeat(5000) + ' ==a==';
const NESTED_LISTS = '- '.repeat(3000) + '==a==';

describe('tryAnalyze', () => {
  it('returns the analysis for ordinary sources', () => {
    expect(tryAnalyze('a ==b==')?.highlights).toHaveLength(1);
  });

  it('refuses sources above the size cap', () => {
    expect(tryAnalyze('a'.repeat(MAX_ANALYZE_LENGTH + 1))).toBeNull();
    expect(tryAnalyze('a'.repeat(MAX_ANALYZE_LENGTH))).not.toBeNull();
  });

  it('survives deeply nested block quotes', () => {
    expect(analyze(NESTED_QUOTES).highlights).toHaveLength(1);
    expect(tryAnalyze(NESTED_QUOTES)?.highlights).toHaveLength(1);
  });

  it('turns a stack overflow into null', () => {
    expect(tryAnalyze(NESTED_LISTS)).toBeNull();
  });

  it('analyzes dense paragraphs in near linear time', () => {
    const source = Array.from({ length: 5000 }, () => '==a==').join(' ');
    const start = performance.now();
    expect(analyze(source).highlights).toHaveLength(5000);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
