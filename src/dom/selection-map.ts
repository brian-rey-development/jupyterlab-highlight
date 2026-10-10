import { alignRendered, IAnalysis, IRange, mapRenderedRange } from '../core';
import { renderedTokens, selectedTokenRange, tokenChars } from './text';

export type AlignedSelection = IRange | 'blank' | 'unmapped' | null;

/**
 * Map a DOM selection inside a rendered host onto the visible text of its
 * analysis. Null when the selection covers no token of the host, 'blank'
 * when it only covers whitespace.
 */
export function alignSelection(
  host: HTMLElement,
  range: Range,
  analysis: IAnalysis
): AlignedSelection {
  const tokens = renderedTokens(host);
  const selected = selectedTokenRange(tokens, range);
  if (!selected) {
    return null;
  }
  const chars = tokenChars(tokens);
  const { visible } = analysis;
  const map = alignRendered(chars, visible);
  const mapped =
    map && mapRenderedRange(chars, map, visible, selected.first, selected.last);
  return !mapped || mapped === 'unmatched' ? 'unmapped' : mapped;
}

export function mapSelection(
  host: HTMLElement,
  range: Range,
  analysis: IAnalysis
): IRange | 'unmapped' | null {
  const mapped = alignSelection(host, range, analysis);
  return mapped === 'blank' ? null : mapped;
}
