import type { TranslationBundle } from '@jupyterlab/translation';
import type { RenderedHosts } from './hosts';
import { ISegment, segmentOrNull } from './selection';
import { isCurrent } from './steps';

export type SaveResult = 'saved' | 'rejected' | 'changed';

export interface ILiveHighlight {
  readonly segment: ISegment;
  readonly index: number;
}

/**
 * The editors keep the snapshot they opened with. When the source changed
 * since, the highlight is looked up again by ordinal and is only accepted
 * while it still has the same text, so a save never lands on another one.
 */
export function resolveLive(
  hosts: RenderedHosts,
  segment: ISegment,
  index: number
): ILiveHighlight | null {
  if (isCurrent(segment)) {
    return { segment, index };
  }
  const expected = segment.analysis.highlights[index]?.text;
  const alive = segment.source.isAlive() && expected !== undefined;
  const fresh = alive ? segmentOrNull(segment.source, hosts) : null;
  const found = fresh?.analysis.highlights[index];
  return fresh && found?.text === expected
    ? { segment: { ...fresh, touched: [index] }, index }
    : null;
}

export function changedMessage(trans: TranslationBundle): string {
  return trans.__(
    'The document changed. Copy your note, then reopen the editor.'
  );
}
