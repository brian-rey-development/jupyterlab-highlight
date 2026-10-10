import type { IEdit } from '../diff';
import type { IAnalysis, IHighlight } from '../model';
import type { IRange } from '../range';
import { MARKER } from '../syntax';
import { removalChange } from './edits';
import { editMapper, IEditMapper } from './mapping';
import { candidatePlacements } from './placement';
import type { IPiece } from './pieces';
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

interface IChosen {
  readonly candidate: IRange;
  readonly merged: readonly IHighlight[];
  readonly edits: IEdit[];
  readonly expected: IExpectedHighlight;
}

function chooseFor(
  base: IAnalysis,
  mapper: IEditMapper,
  piece: IPiece,
  merged: readonly IHighlight[],
  style: IStyle
): IChosen | null {
  const target = mergedTarget(mapper, piece.range, merged);
  const container = base.containers[piece.container];
  const candidate = candidatePlacements(base, container, target)[0];
  if (!candidate) {
    return null;
  }
  return { candidate, merged, ...placementEdits(base, candidate, style) };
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
  readonly chosen: IChosen[];
}

function chooseAll(
  removed: { base: IAnalysis; edits: IEdit[] },
  pieces: readonly IPiece[],
  mergedPer: ReadonlyArray<readonly IHighlight[]>,
  style: Omit<IStyle, 'note'>
): IPicked | null {
  const mapper = editMapper(removed.edits);
  const chosen = pieces.map((piece, i) => {
    const full = { ...style, note: noteOf(mergedPer[i]) };
    return chooseFor(removed.base, mapper, piece, mergedPer[i], full);
  });
  const complete = chosen.filter((c): c is IChosen => c !== null);
  return complete.length === chosen.length
    ? { base: removed.base, chosen: complete }
    : null;
}

function choose(
  analysis: IAnalysis,
  pieces: readonly IPiece[],
  color: string,
  options: IPlanOptions
): IPicked | null {
  const mergedPer = pieces.map(piece => overlapping(analysis, piece));
  if (mergedPer.some(merged => distinctNotes(merged) > 1)) {
    return null;
  }
  const removed = removeAll(analysis, mergedPer.flat());
  return removed
    ? chooseAll(removed, pieces, mergedPer, { color, options })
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

function verifyChosen(picked: IPicked, mapper: IEditMapper, edits: IEdit[]) {
  const expected = picked.chosen.map(c => afterCoordinates(c, mapper));
  return verifyEdit(picked.base, edits, new Set(), expected);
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

/**
 * Place every piece with one verification instead of one per piece, which
 * is quadratic in the number of blocks. It only tries each piece's
 * preferred placement, so any doubt returns null and the caller falls back
 * to placing the pieces one at a time.
 */
export function placeInOneStep(
  analysis: IAnalysis,
  pieces: readonly IPiece[],
  color: string,
  options: IPlanOptions
): IBatch | null {
  const picked = choose(analysis, pieces, color, options);
  if (!picked) {
    return null;
  }
  const edits = picked.chosen.flatMap(c => c.edits);
  const mapper = editMapper(edits);
  const verified = verifyChosen(picked, mapper, edits);
  if (!verified.ok) {
    return null;
  }
  return finish(picked.chosen, verified, mapper);
}
