import { tryAnalyze, MAX_ANALYZE_LENGTH } from '../safe';
import {
  longProse,
  looseList,
  manyHeadings,
  manyParagraphs,
  nestedOutline,
  readmeLike,
  tightList,
  wideTable,
  withLongFence
} from './documents';

const REALISTIC_BUDGET_MS = 1000;

describe('ordinary documents stay analyzable', () => {
  it.each<[string, string]>([
    ['a 49 KB README like document', readmeLike(49_000)],
    ['a 40 KB document with a 600 line fenced block', withLongFence(600)],
    ['a 300 row table', wideTable(300)],
    ['a 2000 item tight list', tightList(2000)],
    ['a 1000 item loose list', looseList(1000)],
    ['a nested outline of 500 groups', nestedOutline(500)],
    ['20 prose lines of 2000 characters', longProse(20, 2000)],
    ['1500 short paragraphs', manyParagraphs(1500)],
    ['500 headings, half of them setext', manyHeadings(500)]
  ])('accepts %s', (_, source) => {
    expect(source.length).toBeLessThanOrEqual(MAX_ANALYZE_LENGTH);
    const started = performance.now();
    expect(tryAnalyze(source)).not.toBeNull();
    expect(performance.now() - started).toBeLessThan(REALISTIC_BUDGET_MS);
  });
});
