import type { IAnalysis } from '../model';
import { IRange, overlaps } from '../range';
import { WHITESPACE } from '../syntax';
import { nodeRange, walk } from '../tree';
import type { FailureReason } from './result';

const BLOCKING_TYPES: Record<string, FailureReason> = {
  code: 'in-code',
  html: 'in-html'
};

export interface IPiece {
  readonly container: number;
  readonly range: IRange;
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
