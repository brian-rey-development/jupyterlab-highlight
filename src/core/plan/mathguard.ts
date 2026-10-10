import type { IEdit } from '../diff';
import type { IAnalysis } from '../model';
import { containsRange, IRange, overlaps } from '../range';
import { editMapper } from './mapping';

interface ISpan {
  readonly original: IRange;
  readonly inserted: IRange;
}

function insertedSpans(edits: readonly IEdit[]): ISpan[] {
  let shift = 0;
  return [...edits]
    .sort((a, b) => a.start - b.start)
    .map(edit => {
      const start = edit.start + shift;
      shift += edit.text.length - (edit.end - edit.start);
      return {
        original: { start: edit.start, end: edit.end },
        inserted: { start, end: start + edit.text.length }
      };
    });
}

/* Math that an edit replaces whole is expected to change. Math that an edit
   only touches is damaged, which no highlight or note edit may do. */
function survivingMath(
  before: IAnalysis,
  spans: readonly ISpan[],
  edits: readonly IEdit[]
): IRange[] | null {
  const mapper = editMapper(edits);
  const kept: IRange[] = [];
  for (const math of before.math) {
    const hits = spans.filter(s => overlaps(s.original, math));
    if (hits.length === 0) {
      kept.push({ start: mapper.start(math.start), end: mapper.end(math.end) });
    } else if (!hits.every(s => containsRange(s.original, math))) {
      return null;
    }
  }
  return kept;
}

function untouchedByInsertions(
  after: IAnalysis,
  spans: readonly ISpan[]
): IRange[] {
  const texts = spans.filter(s => s.inserted.end > s.inserted.start);
  return after.math.filter(m => !texts.some(s => overlaps(s.inserted, m)));
}

/**
 * True when the math JupyterLab hides from the markdown parser is the same
 * before and after `edits`, apart from math inside text the edits replace.
 * Markers next to a code span can otherwise turn plain dollar signs into a
 * formula, or a formula into plain text.
 */
export function mathUnchanged(
  before: IAnalysis,
  after: IAnalysis,
  edits: readonly IEdit[]
): boolean {
  const spans = insertedSpans(edits);
  const kept = survivingMath(before, spans, edits);
  const now = untouchedByInsertions(after, spans);
  return (
    kept !== null &&
    kept.length === now.length &&
    kept.every((m, i) => m.start === now[i].start && m.end === now[i].end)
  );
}
