import type { IEdit } from '../diff';
import type { IAnalysis, IHighlight } from '../model';
import { MARKER } from '../syntax';
import { removalChange } from './edits';
import { editMapper, IEditMapper } from './mapping';
import { firstHolding, IChosen } from './blockcheck';
import { candidatePlacements } from './placement';
import type { IPiece } from './pieces';
import { MAX_ANALYZE_LENGTH } from '../safe';
import {
  addedChange,
  distinctNotes,
  IStyle,
  mergedTarget,
  overlapping,
  placementEdits,
  removalEdits
} from './place';
import type { IChange, IPlanOptions } from './result';
import { IExpectedHighlight, IVerifiedEdit, verifyEdit } from './verify';

export interface IBatch {
  readonly source: string;
  readonly changes: readonly IChange[];
  /** Opening offsets of the created highlights in `source`. */
  readonly created: readonly number[];
}

function optionsFor(
  base: IAnalysis,
  mapper: IEditMapper,
  piece: IPiece,
  merged: readonly IHighlight[],
  style: IStyle
): IChosen[] {
  const target = mergedTarget(mapper, piece.range, merged);
  const container = base.containers[piece.container];
  return candidatePlacements(base, container, target).map(candidate => ({
    candidate,
    merged,
    ...placementEdits(base, candidate, style)
  }));
}

function afterCoordinates(
  chosen: IChosen,
  mapper: IEditMapper
): IExpectedHighlight {
  const { candidate, expected } = chosen;
  return {
    ...expected,
    start: mapper.end(candidate.start),
    end: mapper.end(candidate.end) + MARKER.length
  };
}

function noteOf(merged: readonly IHighlight[]) {
  return merged.find(h => h.note)?.note ?? null;
}

function removeAll(analysis: IAnalysis, merged: readonly IHighlight[]) {
  const edits = removalEdits(merged);
  const touched = new Set(merged.map(h => h.index));
  const verified = verifyEdit(analysis, edits, touched, []);
  return verified.ok ? { base: verified.analysis, edits } : null;
}

interface IPicked {
  readonly base: IAnalysis;
  readonly options: IChosen[][];
}

function optionsForAll(
  removed: { base: IAnalysis; edits: IEdit[] },
  pieces: readonly IPiece[],
  mergedPer: ReadonlyArray<readonly IHighlight[]>,
  style: Omit<IStyle, 'note'>
): IChosen[][] {
  const mapper = editMapper(removed.edits);
  return pieces.map((piece, i) => {
    const full = { ...style, note: noteOf(mergedPer[i]) };
    return optionsFor(removed.base, mapper, piece, mergedPer[i], full);
  });
}

function choose(
  analysis: IAnalysis,
  pieces: readonly IPiece[],
  color: string,
  options: IPlanOptions
): IPicked | null {
  const mergedPer = pieces.map(piece => overlapping(analysis, piece));
  const removed = mergedPer.some(merged => distinctNotes(merged) > 1)
    ? null
    : removeAll(analysis, mergedPer.flat());
  const all = removed
    ? optionsForAll(removed, pieces, mergedPer, { color, options })
    : [];
  return removed && all.every(list => list.length > 0)
    ? { base: removed.base, options: all }
    : null;
}

function changesFor(
  chosen: readonly IChosen[],
  created: readonly number[],
  highlights: readonly IHighlight[]
): IChange[] {
  const byOpen = new Map(highlights.map(h => [h.open.start, h]));
  return chosen.flatMap((c, i) => {
    const made = byOpen.get(created[i]);
    return [
      ...c.merged.map(removalChange),
      ...(made ? [addedChange(made)] : [])
    ];
  });
}

function verifyChosen(base: IAnalysis, chosen: readonly IChosen[]) {
  const edits = chosen.flatMap(c => c.edits);
  const mapper = editMapper(edits);
  const expected = chosen.map(c => afterCoordinates(c, mapper));
  return { verified: verifyEdit(base, edits, new Set(), expected), mapper };
}

/*
 * Pieces sit in different blocks, so a bad placement can be found by
 * halving: a group that verifies is kept whole, a failing single piece
 * moves on to its next candidate, and a piece that runs out is reported.
 */
function settle(
  base: IAnalysis,
  options: ReadonlyArray<readonly IChosen[]>,
  indices: readonly number[],
  levels: number[]
): number | null {
  const chosen = indices.map(i => options[i][levels[i]]);
  if (indices.length === 0 || verifyChosen(base, chosen).verified.ok) {
    return null;
  }
  if (indices.length > 1) {
    const mid = indices.length >> 1;
    const left = settle(base, options, indices.slice(0, mid), levels);
    return left ?? settle(base, options, indices.slice(mid), levels);
  }
  levels[indices[0]] += 1;
  const more = levels[indices[0]] < options[indices[0]].length;
  return more ? settle(base, options, indices, levels) : indices[0];
}

export interface IBatchRefusal {
  readonly reason: 'too-large';
}

export interface IBatchFailure {
  /** Index of the piece whose every candidate placement was refused. */
  readonly piece: number;
}

function projectedLength(picked: IPicked): number {
  const growth = picked.options
    .flatMap(list => list[0].edits)
    .reduce((sum, e) => sum + e.text.length - (e.end - e.start), 0);
  return picked.base.source.length + growth;
}

function finish(
  chosen: readonly IChosen[],
  verified: IVerifiedEdit,
  mapper: IEditMapper
): IBatch {
  const created = chosen.map(c => mapper.end(c.candidate.start));
  const changes = changesFor(chosen, created, verified.analysis.highlights);
  return { source: verified.source, changes, created };
}

interface ISettled {
  readonly picked: IPicked;
  readonly levels: number[];
  readonly failed: number | null;
}

function settleAll(picked: IPicked): ISettled {
  const levels = picked.options.map(list => firstHolding(picked.base, list));
  const exhausted = levels.findIndex(
    (level, i) => level >= picked.options[i].length
  );
  const all = picked.options.map((_, i) => i);
  const failed =
    exhausted >= 0
      ? exhausted
      : settle(picked.base, picked.options, all, levels);
  return { picked, levels, failed };
}

function verifiedBatch(picked: IPicked, levels: readonly number[]) {
  const chosen = picked.options.map((list, i) => list[levels[i]]);
  const { verified, mapper } = verifyChosen(picked.base, chosen);
  return verified.ok ? finish(chosen, verified, mapper) : null;
}

/**
 * Place every piece with a handful of verifications instead of one per
 * piece, which is quadratic in the number of blocks. Each piece takes the
 * first of its candidate placements that verifies. Null means the batch
 * cannot be trusted and the caller places the pieces one at a time.
 */
export function placeInOneStep(
  analysis: IAnalysis,
  pieces: readonly IPiece[],
  color: string,
  options: IPlanOptions
): IBatch | IBatchFailure | IBatchRefusal | null {
  const picked = choose(analysis, pieces, color, options);
  if (!picked) {
    return null;
  }
  if (projectedLength(picked) > MAX_ANALYZE_LENGTH) {
    return { reason: 'too-large' };
  }
  const { levels, failed } = settleAll(picked);
  if (failed !== null) {
    return { piece: failed };
  }
  return verifiedBatch(picked, levels);
}
