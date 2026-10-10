import type { IEdit } from '../diff';
import type { IAnalysis, IHighlight, INoteLink } from '../model';
import { IRange, overlaps } from '../range';
import { isColorName, MARKER, noteReference, openMarker } from '../syntax';
import { walk, nodeRange } from '../tree';
import { candidatePlacements } from './placement';
import {
  fail,
  FailureReason,
  IChange,
  IPlanOptions,
  PlanResult,
  succeed
} from './result';
import { IExpectedHighlight, mapEnd, mapStart, verifyEdit } from './verify';

const WHITESPACE = /\s/;
const BLOCKING_TYPES: Record<string, FailureReason> = {
  code: 'in-code',
  html: 'in-html'
};

export interface IPiece {
  readonly container: number;
  readonly range: IRange;
}

interface IPlaced {
  readonly analysis: IAnalysis;
  readonly start: number;
  readonly changes: readonly IChange[];
}

export function wholeRange(h: IHighlight): IRange {
  return { start: h.open.start, end: h.close.end };
}

type VisibleToken = IAnalysis['visible'][number];

function isBlank(token: VisibleToken): boolean {
  return token.kind === 'char' && WHITESPACE.test(token.char);
}

function selectedContainer(
  analysis: IAnalysis,
  token: VisibleToken,
  selection: IRange
): IAnalysis['containers'][number] | null {
  const container =
    token.container === null ? null : analysis.containers[token.container];
  if (!container || container.definition !== null) {
    return null;
  }
  return isBlank(token) || !overlaps(token, selection) ? null : container;
}

/** Selection split per block and trimmed to visible, non blank text. */
export function selectionPieces(
  analysis: IAnalysis,
  selection: IRange
): IPiece[] {
  const byContainer = new Map<number, IRange>();
  for (const token of analysis.visible) {
    const container = selectedContainer(analysis, token, selection);
    if (!container) {
      continue;
    }
    const seen = byContainer.get(container.index);
    byContainer.set(container.index, {
      start: seen?.start ?? token.start,
      end: token.end
    });
  }
  return [...byContainer].map(([container, range]) => ({ container, range }));
}

function onlyBlankText(analysis: IAnalysis, selection: IRange): boolean {
  const touched = analysis.visible.filter(
    t => t.container !== null && overlaps(t, selection)
  );
  return (
    touched.length > 0 &&
    touched.every(t => t.kind === 'char' && WHITESPACE.test(t.char))
  );
}

export function emptySelectionReason(
  analysis: IAnalysis,
  selection: IRange
): FailureReason {
  if (onlyBlankText(analysis, selection)) {
    return 'empty-selection';
  }
  let reason: FailureReason = 'outside-text';
  walk(analysis.tree, node => {
    const blocking = BLOCKING_TYPES[node.type];
    if (blocking && overlaps(nodeRange(node), selection)) {
      reason = blocking;
    }
  });
  const inMath = analysis.math.some(m => overlaps(m, selection));
  return reason === 'outside-text' && inMath ? 'in-math' : reason;
}

function removalEdits(highlights: readonly IHighlight[]): IEdit[] {
  return highlights
    .flatMap(h => [h.open, h.close, ...(h.note ? [h.note.ref] : [])])
    .map(r => ({ start: r.start, end: r.end, text: '' }))
    .sort((a, b) => a.start - b.start);
}

function mergedTarget(
  edits: readonly IEdit[],
  piece: IRange,
  merged: readonly IHighlight[]
): IRange {
  const starts = [piece.start, ...merged.map(h => h.content.start)];
  const ends = [piece.end, ...merged.map(h => h.content.end)];
  return {
    start: mapStart(edits, Math.min(...starts)),
    end: mapEnd(edits, Math.max(...ends))
  };
}

function change(kind: IChange['kind'], h: IHighlight): IChange {
  return {
    kind,
    text: h.text,
    color: h.color,
    note: h.note?.identifier ?? null
  };
}

interface IStyle {
  readonly color: string;
  readonly note: INoteLink | null;
  readonly options: IPlanOptions;
}

function placementEdits(base: IAnalysis, candidate: IRange, style: IStyle) {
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

function tryPlacement(
  base: IAnalysis,
  candidate: IRange,
  style: IStyle
): IPlaced | null {
  const { edits, expected } = placementEdits(base, candidate, style);
  const verified = verifyEdit(base, edits, new Set(), [expected]);
  if (!verified) {
    return null;
  }
  const created = verified.analysis.highlights.find(
    h => h.open.start === candidate.start
  );
  const changes = created ? [change('added', created)] : [];
  return { analysis: verified.analysis, start: candidate.start, changes };
}

function overlapping(analysis: IAnalysis, piece: IPiece): IHighlight[] {
  return analysis.highlights.filter(
    h => h.container === piece.container && overlaps(wholeRange(h), piece.range)
  );
}

function distinctNotes(highlights: readonly IHighlight[]): number {
  return new Set(highlights.flatMap(h => (h.note ? [h.note.identifier] : [])))
    .size;
}

function firstPlacement(
  base: IAnalysis,
  piece: IPiece,
  target: IRange,
  style: IStyle
) {
  const container = base.containers[piece.container];
  for (const candidate of candidatePlacements(base, container, target)) {
    const placed = tryPlacement(base, candidate, style);
    if (placed) {
      return placed;
    }
  }
  return null;
}

/** Strip the highlights a piece overlaps so they can merge into it. */
function withoutMerged(analysis: IAnalysis, merged: readonly IHighlight[]) {
  const removal = removalEdits(merged);
  const touched = new Set(merged.map(h => h.index));
  const base = verifyEdit(analysis, removal, touched, []);
  return base ? { base: base.analysis, removal } : null;
}

function placeMerged(
  analysis: IAnalysis,
  piece: IPiece,
  merged: readonly IHighlight[],
  style: IStyle
): IPlaced | null {
  const stripped = withoutMerged(analysis, merged);
  if (!stripped) {
    return null;
  }
  const target = mergedTarget(stripped.removal, piece.range, merged);
  return firstPlacement(stripped.base, piece, target, style);
}

function placePiece(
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
  if (!placed) {
    return 'unsafe-markup';
  }
  const removed = merged.map(h => change('removed', h));
  return { ...placed, changes: [...removed, ...placed.changes] };
}

export interface IHighlightPlan {
  readonly result: PlanResult;
  /** Opening offsets of the created highlights in the new source. */
  readonly created: readonly number[];
}

function refused(reason: FailureReason): IHighlightPlan {
  return { result: fail(reason), created: [] };
}

interface IProgress {
  readonly current: IAnalysis;
  readonly changes: readonly IChange[];
  readonly created: readonly number[];
}

function advance(progress: IProgress, placed: IPlaced): IProgress {
  const shift = placed.analysis.source.length - progress.current.source.length;
  return {
    current: placed.analysis,
    changes: [...placed.changes, ...progress.changes],
    created: [placed.start, ...progress.created.map(o => o + shift)]
  };
}

function placeAll(
  analysis: IAnalysis,
  pieces: readonly IPiece[],
  color: string,
  options: IPlanOptions
): IHighlightPlan {
  let progress: IProgress = { current: analysis, changes: [], created: [] };
  for (const piece of [...pieces].reverse()) {
    const placed = placePiece(progress.current, piece, color, options);
    if (typeof placed === 'string') {
      return refused(placed);
    }
    progress = advance(progress, placed);
  }
  const { current, changes, created } = progress;
  return { result: succeed(analysis.source, current.source, changes), created };
}

export function planHighlightDetailed(
  analysis: IAnalysis,
  selection: IRange,
  color: string,
  options: IPlanOptions
): IHighlightPlan {
  if (!isColorName(color)) {
    return refused('invalid-color');
  }
  const pieces = selectionPieces(analysis, selection);
  return pieces.length === 0
    ? refused(emptySelectionReason(analysis, selection))
    : placeAll(analysis, pieces, color, options);
}

/**
 * Highlight the visible text inside `selection` (source offsets) in
 * `color`. Selections spanning several blocks produce one highlight per
 * block; highlights the selection overlaps are merged into the new one.
 */
export function planHighlight(
  analysis: IAnalysis,
  selection: IRange,
  color: string,
  options: IPlanOptions
): PlanResult {
  return planHighlightDetailed(analysis, selection, color, options).result;
}
