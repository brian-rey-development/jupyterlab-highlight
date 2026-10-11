import type { IAnalysis } from '../core';
import type { RenderedHosts } from './hosts';
import { ISegment, segmentOrNull } from './segments';
import { isCurrent } from './steps';

export type SaveResult = 'saved' | 'rejected' | 'changed';

export interface ILiveHighlight {
  readonly segment: ISegment;
  readonly index: number;
}

function isSameHighlight(
  before: IAnalysis,
  after: IAnalysis,
  index: number
): boolean {
  const old = before.highlights[index];
  const live = after.highlights[index];
  return (
    live !== undefined &&
    live.text === old.text &&
    live.note?.identifier === old.note?.identifier &&
    after.source.startsWith(before.source.slice(0, old.content.end))
  );
}

/**
 * The editors keep the snapshot they opened with. When the source changed
 * since, the highlight is looked up again by ordinal and is only accepted
 * when everything up to the end of its content is byte for byte the same,
 * and its text and note are too. Anything weaker lets a repeated text or a
 * swapped note send the save to a neighbour.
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
  const same =
    fresh && isSameHighlight(segment.analysis, fresh.analysis, index);
  return fresh && same
    ? { segment: { ...fresh, touched: [index] }, index }
    : null;
}
