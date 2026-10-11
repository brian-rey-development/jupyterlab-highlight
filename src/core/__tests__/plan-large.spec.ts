import { planHighlight } from '../plan/highlight';
import { MAX_ANALYZE_LENGTH, tryAnalyze } from '../safe';

const MAX_MS = 1000;
const PARAGRAPHS = 3_500;
const OPTIONS = { defaultColor: 'yellow', notePrefix: 'hl-' };

describe('highlighting a document that would outgrow the size cap', () => {
  const source = '<http://x.y>\n\n'.repeat(PARAGRAPHS);

  it('refuses at once instead of placing block by block', () => {
    expect(source.length).toBeLessThanOrEqual(MAX_ANALYZE_LENGTH);
    const analysis = tryAnalyze(source);
    if (analysis === null) {
      throw new Error('the fixture must be analyzable');
    }
    const started = performance.now();
    const plan = planHighlight(
      analysis,
      { start: 0, end: source.length },
      'yellow',
      OPTIONS
    );
    expect(plan).toEqual({ ok: false, reason: 'too-large' });
    expect(performance.now() - started).toBeLessThan(MAX_MS);
  });
});
