import type { IEdit } from '../diff';
import type { IAnalysis, IHighlight, INoteLink } from '../model';
import { IRange, overlaps } from '../range';
import { MARKER, noteReference, openMarker } from '../syntax';
import { removalChange, syntaxEdits, wholeRange } from './edits';
import { editMapper, IEditMapper } from './mapping';
import { candidatePlacements } from './placement';
import type { IPiece } from './pieces';
import type { FailureReason, IChange, IPlanOptions } from './result';
import { IExpectedHighlight, IVerifyFailure, verifyEdit } from './verify';

export interface IPlaced {
  readonly analysis: IAnalysis;
  readonly start: number;
  readonly changes: readonly IChange[];
}

export interface IStyle {
  readonly color: string;
  readonly note: INoteLink | null;
  readonly options: IPlanOptions;
}

export function removalEdits(highlights: readonly IHighlight[]): IEdit[] {
  return highlights.flatMap(syntaxEdits).sort((a, b) => a.start - b.start);
}

export function mergedTarget(
  mapper: IEditMapper,
  piece: IRange,
  merged: readonly IHighlight[]
): IRange {
  const starts = [piece.start, ...merged.map(h => h.content.start)];
  const ends = [piece.end, ...merged.map(h => h.content.end)];
  return {
    start: mapper.start(Math.min(...starts)),
    end: mapper.end(Math.max(...ends))
  };
}

export function addedChange(h: IHighlight): IChange {
  return {
    kind: 'added',
    text: h.text,
    color: h.color,
    note: h.note?.identifier ?? null
  };
}

/** Insertions wrapping `candidate`, and the highlight they must create. */
export function placementEdits(
  base: IAnalysis,
  candidate: IRange,
  style: IStyle
) {
  const content = base.source.slice(candidate.start, candidate.end);
  const open = openMarker(style.color, style.options.defaultColor, content);
  const close = MARKER + (style.note ? noteReference(style.note.label) : '');
  const edits: IEdit[] = [
    { start: candidate.start, end: candidate.start, text: open },
    { start: candidate.end, end: candidate.end, text: close }
  ];
  const expected: IExpectedHighlight = {
    start: candidate.start,
    end: candidate.end + open.length + MARKER.length,
    color: open === MARKER ? null : style.color,
    note: style.note?.identifier ?? null
  };
  return { edits, expected };
}

type Refusal = IVerifyFailure['reason'];

function tryPlacement(
  base: IAnalysis,
  candidate: IRange,
  style: IStyle
): IPlaced | Refusal {
  const { edits, expected } = placementEdits(base, candidate, style);
  const verified = verifyEdit(base, edits, new Set(), [expected]);
  if (!verified.ok) {
    return verified.reason;
  }
  const created = verified.analysis.highlights.find(
    h => h.open.start === candidate.start
  );
  const changes = created ? [addedChange(created)] : [];
  return { analysis: verified.analysis, start: candidate.start, changes };
}

export function overlapping(analysis: IAnalysis, piece: IPiece): IHighlight[] {
  return analysis.highlights.filter(
    h => h.container === piece.container && overlaps(wholeRange(h), piece.range)
  );
}

export function distinctNotes(highlights: readonly IHighlight[]): number {
  return new Set(highlights.flatMap(h => (h.note ? [h.note.identifier] : [])))
    .size;
}

function firstPlacement(
  base: IAnalysis,
  piece: IPiece,
  target: IRange,
  style: IStyle
): IPlaced | Refusal {
  const container = base.containers[piece.container];
  let refusal: Refusal = 'unsafe-markup';
  for (const candidate of candidatePlacements(base, container, target)) {
    const placed = tryPlacement(base, candidate, style);
    if (typeof placed !== 'string') {
      return placed;
    }
    refusal = placed === 'too-large' ? placed : refusal;
  }
  return refusal;
}

function withoutMerged(analysis: IAnalysis, merged: readonly IHighlight[]) {
  const removal = removalEdits(merged);
  const touched = new Set(merged.map(h => h.index));
  const base = verifyEdit(analysis, removal, touched, []);
  return base.ok ? { base: base.analysis, removal } : base.reason;
}

function placeMerged(
  analysis: IAnalysis,
  piece: IPiece,
  merged: readonly IHighlight[],
  style: IStyle
): IPlaced | Refusal {
  const stripped = withoutMerged(analysis, merged);
  if (typeof stripped === 'string') {
    return stripped;
  }
  const mapper = editMapper(stripped.removal);
  const target = mergedTarget(mapper, piece.range, merged);
  return firstPlacement(stripped.base, piece, target, style);
}

/** Replace what the piece overlaps with one highlight, verified on its own. */
export function placePiece(
  analysis: IAnalysis,
  piece: IPiece,
  color: string,
  options: IPlanOptions
): IPlaced | FailureReason {
  const merged = overlapping(analysis, piece);
  if (distinctNotes(merged) > 1) {
    return 'conflicting-notes';
  }
  const note = merged.find(h => h.note)?.note ?? null;
  const placed = placeMerged(analysis, piece, merged, { color, note, options });
  if (typeof placed === 'string') {
    return placed;
  }
  const removed = merged.map(removalChange);
  return { ...placed, changes: [...removed, ...placed.changes] };
}
