import fc from 'fast-check';
import { analyze } from '../analyze';
import { applyEdits } from '../diff';
import { planRemove, planRemoveAt } from '../plan/remove';
import { planRemoveNote } from '../plan/note';
import { tryAnalyze } from '../safe';
import {
  isPortable,
  select,
  renderHighlighted,
  RENDERERS,
  stripMarks
} from './helpers';
import { noteDocument, PROPERTY_RUNS, soupWithOrphans } from './soup';

function rendersLike(after: string, before: string): boolean {
  return RENDERERS.every(
    ([, render]) =>
      stripMarks(renderHighlighted(after, render)) ===
      stripMarks(renderHighlighted(before, render))
  );
}

describe('removals with orphaned definitions around', () => {
  it('only apply when the rendering is preserved', () => {
    let applied = 0;
    fc.assert(
      fc.property(noteDocument, fc.nat(), (source, pick) => {
        const analysis = tryAnalyze(source);
        if (
          !analysis ||
          analysis.highlights.length === 0 ||
          !isPortable(source)
        ) {
          return true;
        }
        const index = pick % analysis.highlights.length;
        const plans = [
          planRemoveAt(analysis, index),
          planRemoveNote(analysis, index)
        ];
        return plans.every(plan => {
          applied += plan.ok ? 1 : 0;
          return !plan.ok || rendersLike(plan.source, source);
        });
      }),
      { numRuns: PROPERTY_RUNS }
    );
    expect(applied).toBeGreaterThan(0);
  });

  it('keeps the analysis of the result consistent', () => {
    const source = '==a==[^hl-1]\n\n[^hl-1]: n\n\n[^o]: orphan\n';
    const result = planRemoveAt(analyze(source), 0);
    expect(result.ok && result.source).toBe('a\n\n[^o]: orphan\n');
  });
});

describe('removing notes whose definitions touch', () => {
  it('removes two highlights with adjacent definitions in one plan', () => {
    const s =
      '[^hl-1]: a\n\n[^hl-2]: b\n\ntext ==x==[^hl-1] ==y==[^hl-2] ==z==';
    const result = planRemove(analyze(s), select(s, 'x y'));
    expect(result.ok && result.source).toBe('text x y ==z==');
  });
});

describe('planned edits', () => {
  it('are strictly increasing, disjoint and rebuild the source', () => {
    fc.assert(
      fc.property(soupWithOrphans, fc.nat(), (source, pick) => {
        const analysis = tryAnalyze(source);
        if (!analysis || analysis.highlights.length === 0) {
          return true;
        }
        const plan = planRemoveAt(analysis, pick % analysis.highlights.length);
        if (!plan.ok) {
          return true;
        }
        const ordered = plan.edits.every(
          (e, i) =>
            i === 0 ||
            (plan.edits[i - 1].end <= e.start &&
              plan.edits[i - 1].start < e.start)
        );
        return ordered && applyEdits(source, plan.edits) === plan.source;
      }),
      { numRuns: PROPERTY_RUNS }
    );
  });
});
