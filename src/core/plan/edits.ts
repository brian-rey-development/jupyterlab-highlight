import type { IEdit } from '../diff';
import type { IHighlight } from '../model';
import type { IRange } from '../range';
import type { IChange } from './result';

export function wholeRange(h: IHighlight): IRange {
  return { start: h.open.start, end: h.close.end };
}

/** Edits deleting the markers and the note reference of a highlight. */
export function syntaxEdits(h: IHighlight): IEdit[] {
  const ranges: IRange[] = [h.open, h.close, ...(h.note ? [h.note.ref] : [])];
  return ranges.map(r => ({ start: r.start, end: r.end, text: '' }));
}

export function removalChange(h: IHighlight): IChange {
  return {
    kind: 'removed',
    text: h.text,
    color: h.color,
    note: h.note?.identifier ?? null
  };
}
