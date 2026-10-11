import type { IHighlight } from '../core';
import type { RenderedHosts } from './hosts';
import { ISegment, segmentOrNull } from './segments';
import { isCurrent } from './steps';

export type SaveResult = 'saved' | 'rejected' | 'changed';

export interface ILiveHighlight {
  readonly segment: ISegment;
  readonly index: number;
}

function sameLeadingTexts(
  before: readonly IHighlight[],
  after: readonly IHighlight[],
  count: number
): boolean {
  return (
    after.length >= count &&
    before.slice(0, count).every((h, i) => h.text === after[i].text)
  );
}

/**
 * The editors keep the snapshot they opened with. When the source changed
 * since, the highlight is looked up again by ordinal and is only accepted
 * while it and every highlight before it still have the same text, so a
 * repeated text never makes a save land on a neighbour.
 */
export function resolveLive(
  hosts: RenderedHosts,
  segment: ISegment,
  index: number
): ILiveHighlight | null {
  if (isCurrent(segment)) {
    return { segment, index };
  }
  const { highlights } = segment.analysis;
  if (index >= highlights.length || !segment.source.isAlive()) {
    return null;
  }
  const fresh = segmentOrNull(segment.source, hosts);
  const matches =
    fresh && sameLeadingTexts(highlights, fresh.analysis.highlights, index + 1);
  return fresh && matches
    ? { segment: { ...fresh, touched: [index] }, index }
    : null;
}
