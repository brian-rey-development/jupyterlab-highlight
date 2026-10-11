import { applyEdits, IEdit } from './diff';
import { MASK_ON } from './mask';
import type { IAnalysis } from './model';
import { definitionRanges } from './noteindex';
import type { IRange } from './range';
import { tryAnalyze } from './safe';

const ESCAPE = '\\';

export function attachedDefinitions(analysis: IAnalysis): IRange[] {
  const attached = new Set(
    analysis.highlights.flatMap(h => (h.note ? [h.note.identifier] : []))
  );
  return definitionRanges(analysis, attached);
}

/** Orphans are escaped so they render as the text they are, not as nothing. */
export function orphanEscapes(analysis: IAnalysis): IEdit[] {
  const orphans = new Set(analysis.orphans.map(def => def.identifier));
  return definitionRanges(analysis, orphans).map(range => ({
    start: range.start,
    end: range.start,
    text: ESCAPE
  }));
}

function hasNotes(analysis: IAnalysis): boolean {
  return analysis.definitions.size > 0 || analysis.highlights.some(h => h.note);
}

function viewEdits(analysis: IAnalysis): IEdit[] {
  const removed = attachedDefinitions(analysis).map(range => ({
    ...range,
    text: ''
  }));
  return [...removed, ...orphanEscapes(analysis)];
}

/**
 * The document as the renderer sees it, apart from highlight markers: no
 * attached definitions, orphans as visible text. Note references stay,
 * since removing them could fuse the markers around them. Block structure
 * has to be judged here, because dropping a definition can make its
 * neighbours merge.
 */
export function renderViewSource(analysis: IAnalysis): string {
  return applyEdits(analysis.source, viewEdits(analysis));
}

function shiftAt(edits: readonly IEdit[], offset: number): number {
  return edits
    .filter(edit => edit.end <= offset)
    .reduce((sum, e) => sum + e.text.length - (e.end - e.start), 0);
}

/* A reference left without its definition is plain text to the analysis,
   so the references of notes are hidden here as they are in the original. */
function withHiddenReferences(analysis: IAnalysis, view: IAnalysis): IAnalysis {
  const edits = viewEdits(analysis);
  const hidden = Uint8Array.from(view.hidden);
  for (const { note } of analysis.highlights) {
    const inside =
      note &&
      edits.some(
        e =>
          e.start <= note.ref.start && note.ref.end <= e.end && e.end > e.start
      );
    if (note && !inside) {
      const start = note.ref.start + shiftAt(edits, note.ref.start);
      const end = note.ref.end + shiftAt(edits, note.ref.start);
      hidden.fill(MASK_ON, start, end);
    }
  }
  return { ...view, hidden };
}

const views = new WeakMap<IAnalysis, IAnalysis | null>();

/** Analysis of the render view, or null when it is too costly to analyze. */
export function renderView(analysis: IAnalysis): IAnalysis | null {
  if (!hasNotes(analysis)) {
    return analysis;
  }
  if (!views.has(analysis)) {
    const view = tryAnalyze(renderViewSource(analysis));
    views.set(analysis, view && withHiddenReferences(analysis, view));
  }
  return views.get(analysis) ?? null;
}
