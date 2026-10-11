import fc from 'fast-check';
import { analyze } from '../analyze';
import { planHighlight, planHighlightDetailed } from '../plan/highlight';
import { planRemoveNote, planSetNote } from '../plan/note';
import { planRecolor } from '../plan/recolor';
import { removeHighlights } from '../plan/remove';
import type { FailureReason } from '../plan/result';
import { structureSignature } from '../signature';
import { COLORS, markdownDocument, proseDocument } from './arbitraries';
import { PROPERTY_RUNS } from './soup';
import {
  isPortable,
  OPTIONS,
  renderHighlighted,
  RENDERERS,
  stripMarks
} from './helpers';

const RUNS = PROPERTY_RUNS;
const PROPERTY_TIMEOUT_MS = 1_800_000;
const REFUSALS: ReadonlySet<FailureReason> = new Set([
  'unsafe-markup',
  'outside-text',
  'in-code',
  'in-math',
  'unchanged',
  'conflicting-notes',
  'empty-selection'
]);

interface IScenario {
  readonly source: string;
  readonly selection: { start: number; end: number };
  readonly color: string;
}

const scenarioOf = (documents: fc.Arbitrary<string>) =>
  fc
    .record({
      source: documents,
      a: fc.nat(),
      b: fc.nat(),
      color: fc.constantFrom(...COLORS)
    })
    .map(({ source, a, b, color }): IScenario => {
      const analysis = analyze(source);
      const count = analysis.visible.length;
      const [x, y] = [a % count, b % count].sort((p, q) => p - q);
      const selection = {
        start: analysis.visible[x].start,
        end: analysis.visible[y].end
      };
      return { source, selection, color };
    });

const scenario = scenarioOf(markdownDocument);
const prose = scenarioOf(proseDocument);

function rendersLike(after: string, before: string): boolean {
  return RENDERERS.every(
    ([, render]) =>
      stripMarks(renderHighlighted(after, render)) ===
      stripMarks(renderHighlighted(before, render))
  );
}

function removeCreated(
  source: string,
  created: readonly number[]
): string | null {
  const after = analyze(source);
  const targets = after.highlights.filter(h => created.includes(h.open.start));
  const removed = removeHighlights(after, targets);
  return removed.ok ? removed.source : null;
}

describe('analysis invariants on generated documents', () => {
  it('lists visible tokens in ascending order of start', () => {
    fc.assert(
      fc.property(markdownDocument, source => {
        const starts = analyze(source).visible.map(token => token.start);
        return starts.every((start, i) => i === 0 || starts[i - 1] <= start);
      }),
      { numRuns: RUNS }
    );
  });

  it('keeps tokens sorted when math follows later tokens', () => {
    const starts = analyze('[a](u/$)`code` ==hi there== $').visible.map(
      token => token.start
    );
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });
});

describe('planner properties on generated documents', () => {
  it(
    'either refuses cleanly or keeps structure, rendering and round trips',
    () => {
      let applied = 0;
      let exempt = 0;
      fc.assert(
        fc.property(scenario, s => {
          const before = analyze(s.source);
          const { result, created } = planHighlightDetailed(
            before,
            s.selection,
            s.color,
            OPTIONS
          );
          if (!result.ok) {
            return REFUSALS.has(result.reason);
          }
          applied += 1;
          const after = analyze(result.source);
          const merged = result.changes.some(c => c.kind === 'removed');
          const roundTrip =
            merged || removeCreated(result.source, created) === s.source;
          const rendered = rendersLike(result.source, s.source);
          exempt += rendered ? 0 : 1;
          return (
            structureSignature(after) === structureSignature(before) &&
            (rendered || !isPortable(s.source)) &&
            roundTrip
          );
        }),
        { numRuns: RUNS }
      );
      expect(applied).toBeGreaterThan(RUNS * 0.6);
      expect(exempt).toBeLessThan(RUNS * 0.01);
    },
    PROPERTY_TIMEOUT_MS
  );

  it(
    'never refuses ordinary prose and always renders identically',
    () => {
      fc.assert(
        fc.property(prose, s => {
          const before = analyze(s.source);
          const { result, created } = planHighlightDetailed(
            before,
            s.selection,
            s.color,
            OPTIONS
          );
          if (!result.ok && result.reason === 'empty-selection') {
            return true;
          }
          return (
            result.ok &&
            rendersLike(result.source, s.source) &&
            removeCreated(result.source, created) === s.source
          );
        }),
        { numRuns: RUNS }
      );
    },
    PROPERTY_TIMEOUT_MS
  );

  it(
    'recolor and notes round trip on every created highlight',
    () => {
      fc.assert(
        fc.property(scenario, fc.string({ maxLength: 40 }), (s, note) => {
          const result = planHighlight(
            analyze(s.source),
            s.selection,
            s.color,
            OPTIONS
          );
          if (!result.ok) {
            return true;
          }
          const after = analyze(result.source);
          const target = after.highlights.findIndex(h => h.note === null);
          if (target < 0) {
            return true;
          }
          const recolored = planRecolor(after, target, 'purple', OPTIONS);
          const noted = planSetNote(after, target, `Note: ${note}`, OPTIONS);
          if (!recolored.ok || !noted.ok) {
            return false;
          }
          const unnoted = planRemoveNote(analyze(noted.source), target);
          const rendered =
            rendersLike(noted.source, s.source) || !isPortable(s.source);
          return unnoted.ok && unnoted.source === result.source && rendered;
        }),
        { numRuns: RUNS / 2 }
      );
    },
    PROPERTY_TIMEOUT_MS
  );
});
