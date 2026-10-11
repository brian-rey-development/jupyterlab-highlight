import fc from 'fast-check';
import { analyze } from '../analyze';
import type { IAnalysis } from '../model';
import { planHighlightWithNote, planRecolorWithNote } from '../plan/compound';
import { planHighlight } from '../plan/highlight';
import { planRemoveNote, planSetNote } from '../plan/note';
import { planRecolor } from '../plan/recolor';
import { planDeleteDefinition, planRemove, planRemoveAt } from '../plan/remove';
import type { PlanResult } from '../plan/result';
import { tryAnalyze } from '../safe';
import { OPTIONS } from './helpers';
import { PROPERTY_RUNS, soup } from './soup';

function failureOf(run: () => unknown): unknown {
  try {
    run();
    return null;
  } catch (error) {
    return error;
  }
}

function isPlanResult(value: PlanResult): boolean {
  return typeof value.ok === 'boolean' && (value.ok || 'reason' in value);
}

function plansOf(analysis: IAnalysis, a: number, b: number): PlanResult[] {
  const { length } = analysis.source;
  const [start, end] = [a % (length + 1), b % (length + 1)].sort(
    (x, y) => x - y
  );
  const selection = { start, end };
  const index = a % Math.max(analysis.highlights.length, 1);
  return [
    planHighlight(analysis, selection, 'yellow', OPTIONS),
    planHighlightWithNote(analysis, selection, 'green', 'n', OPTIONS),
    planRecolor(analysis, index, 'pink', OPTIONS),
    planRecolorWithNote(analysis, index, 'pink', 'n', OPTIONS),
    planSetNote(analysis, index, 'note', OPTIONS),
    planRemove(analysis, selection),
    planRemoveAt(analysis, index),
    planRemoveNote(analysis, index),
    planDeleteDefinition(analysis, 'a'),
    planDeleteDefinition(analysis, 'hl-1')
  ];
}

describe('totality on token soup', () => {
  it('analyze never throws a non RangeError and tokens are finite', () => {
    fc.assert(
      fc.property(soup, source => {
        const error = failureOf(() => analyze(source));
        if (error !== null) {
          return error instanceof RangeError;
        }
        return analyze(source).visible.every(
          t => Number.isFinite(t.start) && Number.isFinite(t.end)
        );
      }),
      { numRuns: PROPERTY_RUNS }
    );
  });

  it('visible tokens stay ordered by start', () => {
    fc.assert(
      fc.property(soup, source => {
        const starts = analyze(source).visible.map(t => t.start);
        return starts.every((s, i) => i === 0 || starts[i - 1] <= s);
      }),
      { numRuns: PROPERTY_RUNS }
    );
  });

  it('every planner answers with a result instead of throwing', () => {
    fc.assert(
      fc.property(soup, fc.nat(), fc.nat(), (source, a, b) => {
        const analysis = tryAnalyze(source);
        return analysis === null || plansOf(analysis, a, b).every(isPlanResult);
      }),
      { numRuns: PROPERTY_RUNS }
    );
  });

  it.each(['>\t<div>&amp;x', '==a==\n>\t<div>&amp;</div>', '>\t<?'])(
    'analyzes a tab inside a quote before html %j',
    source => {
      const analysis = tryAnalyze(source);
      expect(analysis).not.toBeNull();
      expect(
        analysis?.visible.every(t => Number.isFinite(t.start + t.end))
      ).toBe(true);
    }
  );

  it('maps html that continues after a tab indented line', () => {
    const analysis = analyze('- <div>\n\t\tx&amp;y</div>');
    const text = analysis.visible
      .map(t => ('char' in t ? t.char : ''))
      .join('');
    expect(text).toContain('x&y');
  });
});
