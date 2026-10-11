import type { IEdit } from '../diff';
import type { IAnalysis, IHighlight } from '../model';
import type { IRange } from '../range';
import { tryAnalyze } from '../safe';
import { nodeRange } from '../tree';
import { IExpectedHighlight, verifyEdit } from './verify';

export interface IChosen {
  readonly candidate: IRange;
  readonly merged: readonly IHighlight[];
  readonly edits: IEdit[];
  readonly expected: IExpectedHighlight;
}

const PLAIN_TEXT = /^[\p{L}\p{N}\s.,;'!?-]*$/u;

function blockAround(base: IAnalysis, at: number): IRange {
  const blocks = base.tree.children;
  let low = 0;
  let high = blocks.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >>> 1;
    if (nodeRange(blocks[mid]).start <= at) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return blocks.length > 0 ? nodeRange(blocks[low]) : { start: 0, end: 0 };
}

function shifted(chosen: IChosen, by: number): IChosen {
  const move = (e: IEdit): IEdit => ({
    ...e,
    start: e.start - by,
    end: e.end - by
  });
  const { expected } = chosen;
  return {
    ...chosen,
    edits: chosen.edits.map(move),
    expected: {
      ...expected,
      start: expected.start - by,
      end: expected.end - by
    }
  };
}

/* A cheap first opinion on one placement, from its own top level block
   alone. Plain text cannot go wrong, and anything the block alone cannot
   judge is left to the verification of the whole document. */
function holdsInBlock(base: IAnalysis, chosen: IChosen): boolean {
  const block = blockAround(base, chosen.candidate.start);
  const text = base.source.slice(block.start, block.end);
  const local = PLAIN_TEXT.test(text) ? null : tryAnalyze(text);
  if (local === null) {
    return true;
  }
  const mine = shifted(chosen, block.start);
  return verifyEdit(local, mine.edits, new Set(), [mine.expected]).ok;
}

/** Index of the first option that holds, or the list length when none does. */
export function firstHolding(
  base: IAnalysis,
  list: readonly IChosen[]
): number {
  const found = list.findIndex(option => holdsInBlock(base, option));
  return found < 0 ? list.length : found;
}
