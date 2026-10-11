import type { IAnalysis } from '../model';
import type { IRange } from '../range';
import { isColorName } from '../syntax';
import { placeInOneStep } from './batch';
import { emptySelectionReason, IPiece, selectionPieces } from './pieces';
import { IPlaced, placePiece } from './place';
import {
  fail,
  FailureReason,
  IChange,
  IPlanOptions,
  PlanResult,
  succeed
} from './result';

export { wholeRange } from './edits';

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

function placeOneByOne(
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

function refuseOrRetry(
  analysis: IAnalysis,
  pieces: readonly IPiece[],
  failed: number,
  color: string,
  options: IPlanOptions
): IHighlightPlan {
  const alone = placePiece(analysis, pieces[failed], color, options);
  return typeof alone === 'string'
    ? refused(alone)
    : placeOneByOne(analysis, pieces, color, options);
}

function placeAll(
  analysis: IAnalysis,
  pieces: readonly IPiece[],
  color: string,
  options: IPlanOptions
): IHighlightPlan {
  const batch = placeInOneStep(analysis, pieces, color, options);
  if (!batch) {
    return placeOneByOne(analysis, pieces, color, options);
  }
  if ('reason' in batch) {
    return refused(batch.reason);
  }
  if ('piece' in batch) {
    return refuseOrRetry(analysis, pieces, batch.piece, color, options);
  }
  const result = succeed(analysis.source, batch.source, batch.changes);
  return { result, created: batch.created };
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
