import { analyze } from '../analyze';
import { MAX_ANALYZE_LENGTH, tryAnalyze } from '../safe';

const HOSTILE_UNITS = ['[a](', '[^a] ', '\\==a\\== ', '*a** ', '_a__ '];
const HOSTILE_TIME_LIMIT_MS = 3000;
const PARAGRAPH_DELIMITER_CAP = 5000;

function repeatedTo(unit: string, length: number): string {
  return unit.repeat(Math.ceil(length / unit.length)).slice(0, length);
}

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

  it.each(HOSTILE_UNITS)(
    'bounds the time of %j repeated up to the size cap',
    unit => {
      const start = performance.now();
      tryAnalyze(repeatedTo(unit, MAX_ANALYZE_LENGTH));
      expect(performance.now() - start).toBeLessThan(HOSTILE_TIME_LIMIT_MS);
    }
  );

  it('refuses a paragraph with too many delimiters and keeps other ones', () => {
    const dense = '*'.repeat(PARAGRAPH_DELIMITER_CAP + 1);
    expect(tryAnalyze(dense)).toBeNull();
    expect(tryAnalyze(`${dense.slice(1)}\n\n==a==`)).not.toBeNull();
    expect(tryAnalyze(`${dense}\r\n \t\r\n==a==`)).toBeNull();
  });

  it('accepts many dense paragraphs that each stay under the cap', () => {
    const paragraph = '*a** '.repeat(PARAGRAPH_DELIMITER_CAP / 3);
    const source = Array(5).fill(paragraph).join('\n\n');
    const start = performance.now();
    expect(tryAnalyze(source)).not.toBeNull();
    expect(performance.now() - start).toBeLessThan(HOSTILE_TIME_LIMIT_MS);
  });

  it('survives tens of thousands of highlights in one paragraph', () => {
    const source = '==a== '.repeat(8000);
    expect(tryAnalyze(source)?.highlights).toHaveLength(8000);
  });
});
