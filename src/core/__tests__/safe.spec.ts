import { analyze } from '../analyze';
import { isTooCostly, LIMITS } from '../cost';
import { MAX_ANALYZE_LENGTH, tryAnalyze } from '../safe';
import { repeatedTo } from './adversarial';

const HOSTILE_UNITS = ['[a](', '[^a] ', '\\==a\\== ', '*a** ', '_a__ '];
const HOSTILE_TIME_LIMIT_MS = 3000;
const NESTED_QUOTES = '>'.repeat(5000) + ' ==a==';
const NESTED_LISTS = '- '.repeat(3000) + '==a==';

const SLOW_SHAPES: ReadonlyArray<readonly [string, string]> = [
  ['setext equals', 'a\n=\n'.repeat(12_500)],
  ['bare equals lines', '=\n'.repeat(25_000)],
  ['setext dashes', 'a\n---\n'.repeat(8_333)],
  ['quote paragraphs', '> a\n\n'.repeat(10_000)],
  ['nested list starts', '- - a\n'.repeat(8_333)],
  ['lazy quote lines', '> a\n' + 'y\n'.repeat(24_000)],
  ['lazy list lines', '- a\n' + 'y\n'.repeat(24_000)],
  ['lazy footnote lines', '[^a]: x\n' + 'y\n'.repeat(24_000)],
  ['html instruction openers', 'a <? '.repeat(10_000)],
  ['html comment openers', 'a <!-- '.repeat(7_000)],
  ['html declaration openers', 'a <!A '.repeat(8_000)],
  ['unclosed tags', '<a\n'.repeat(16_666)],
  ['fence lookalike inside html', '<!--\n```\n-->\n\n' + '*a** '.repeat(9_700)],
  ['unmatched closers', 'a ]'.repeat(12_000)]
];

describe('tryAnalyze', () => {
  it('returns the analysis for ordinary sources', () => {
    expect(tryAnalyze('a ==b==')?.highlights).toHaveLength(1);
  });

  it('refuses sources above the size cap', () => {
    expect(tryAnalyze('a'.repeat(MAX_ANALYZE_LENGTH + 1))).toBeNull();
    expect(tryAnalyze('a'.repeat(MAX_ANALYZE_LENGTH))).not.toBeNull();
  });

  it('survives block quotes nested within the depth cap', () => {
    const quotes = '>'.repeat(LIMITS.containerDepth) + ' ==a==';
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

  it('does not track fences, so dense looking code is refused', () => {
    const code = '```\n' + '*a** '.repeat(LIMITS.runEmphasis) + '\n```\n';
    expect(tryAnalyze(`${code}\n==a==`)).toBeNull();
  });

  it('refuses closing brackets in bulk and keeps ordinary links', () => {
    expect(tryAnalyze('a] '.repeat(LIMITS.docClosers + 1))).toBeNull();
    expect(tryAnalyze('[a](b) '.repeat(LIMITS.docClosers - 1))).not.toBeNull();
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
    const dense = '*'.repeat(LIMITS.runEmphasis + 1);
    expect(tryAnalyze(dense)).toBeNull();
    expect(tryAnalyze(`${dense.slice(1)}\n\n==a==`)).not.toBeNull();
    expect(tryAnalyze(`${dense}\r\n \t\r\n==a==`)).toBeNull();
  });

  it('accepts several moderately dense paragraphs', () => {
    const paragraph = '*a** '.repeat(300);
    const source = Array(5).fill(paragraph).join('\n\n');
    const start = performance.now();
    expect(tryAnalyze(source)).not.toBeNull();
    expect(performance.now() - start).toBeLessThan(HOSTILE_TIME_LIMIT_MS);
  });

  it('refuses dense paragraphs once their total passes the document cap', () => {
    const paragraph = '*a** '.repeat(LIMITS.runEmphasis / 3 - 10);
    expect(tryAnalyze(Array(2).fill(paragraph).join('\n\n'))).toBeNull();
  });

  it('survives tens of thousands of highlights in one paragraph', () => {
    const source = '==a== '.repeat(8000);
    expect(tryAnalyze(source)?.highlights).toHaveLength(8000);
  });
});

describe('cost model', () => {
  it.each(SLOW_SHAPES)('refuses %s before parsing', (_, source) => {
    expect(source.length).toBeLessThanOrEqual(MAX_ANALYZE_LENGTH + 5000);
    const started = performance.now();
    expect(isTooCostly(source)).toBe(true);
    expect(performance.now() - started).toBeLessThan(200);
  });

  it('treats every line ending the same', () => {
    const crlf = 'a\r\n=\r\n'.repeat(12_000);
    const cr = 'a\r=\r'.repeat(12_000);
    expect(isTooCostly(crlf)).toBe(true);
    expect(isTooCostly(cr)).toBe(true);
  });

  it('lets one long quote, list or paragraph through', () => {
    expect(isTooCostly('> a\n'.repeat(2000))).toBe(false);
    expect(isTooCostly('- a\n'.repeat(2000))).toBe(false);
    expect(isTooCostly('a\n'.repeat(4000))).toBe(false);
    expect(isTooCostly('> - a\n'.repeat(2000))).toBe(false);
  });

  it('does not count a loose list as many lists', () => {
    expect(isTooCostly('- a\n\n'.repeat(5000))).toBe(false);
  });

  it('counts a quote closed by a blank line as a new quote each time', () => {
    expect(isTooCostly('> a\n\n'.repeat(10_000))).toBe(true);
    expect(isTooCostly('> a\n\n'.repeat(100))).toBe(false);
  });

  it('scales the splice budget with the document length', () => {
    const unit = '> a\n\n';
    expect(isTooCostly(unit.repeat(2_000))).toBe(false);
    expect(isTooCostly(unit.repeat(10_000))).toBe(true);
  });
});
