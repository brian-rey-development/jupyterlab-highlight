import { analyze } from '../analyze';
import { MAX_ANALYZE_LENGTH, MAX_CONTAINER_DEPTH, tryAnalyze } from '../safe';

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

  it('survives block quotes nested within the depth cap', () => {
    const quotes = '>'.repeat(MAX_CONTAINER_DEPTH) + ' ==a==';
    expect(tryAnalyze(quotes)?.highlights).toHaveLength(1);
  });

  it('refuses containers nested beyond the depth cap without parsing', () => {
    expect(analyze(NESTED_QUOTES).highlights).toHaveLength(1);
    expect(tryAnalyze(NESTED_QUOTES)).toBeNull();
    expect(tryAnalyze(NESTED_LISTS)).toBeNull();
  });

  it.each([
    ['dashes', '- '.repeat(4000) + 'x'],
    ['ordered', '1) '.repeat(9000) + 'x'],
    ['quoted dashes', '> - '.repeat(5000) + 'x']
  ])('answers quickly for %s nested on one line', (_, source) => {
    const start = performance.now();
    expect(tryAnalyze(source)).toBeNull();
    expect(performance.now() - start).toBeLessThan(200);
  });

  it('counts nesting per line, not per document', () => {
    const source = Array.from({ length: 300 }, () => '> - a').join('\n');
    expect(tryAnalyze(source)).not.toBeNull();
  });

  it('accepts thousands of footnote definitions', () => {
    const source = '[^a]: x\n'.repeat(6000);
    expect(source.length).toBeGreaterThan(40_000);
    const start = performance.now();
    expect(tryAnalyze(source)).not.toBeNull();
    expect(performance.now() - start).toBeLessThan(HOSTILE_TIME_LIMIT_MS);
  });

  it('does not count delimiters inside fenced code', () => {
    const code = '```\n' + '*a** '.repeat(PARAGRAPH_DELIMITER_CAP) + '\n```\n';
    expect(tryAnalyze(`${code}\n==a==`)?.highlights).toHaveLength(1);
    const lie = '```a`\n' + '*'.repeat(PARAGRAPH_DELIMITER_CAP + 1);
    expect(tryAnalyze(lie)).toBeNull();
  });

  it('keeps bracket heavy paragraphs bounded', () => {
    const start = performance.now();
    expect(tryAnalyze('[a] '.repeat(12_500))).toBeNull();
    expect(tryAnalyze('[a] '.repeat(3_700))).not.toBeNull();
    expect(performance.now() - start).toBeLessThan(HOSTILE_TIME_LIMIT_MS);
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
