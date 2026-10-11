import { EXTENSION_ID } from './constants';
import type { Problem } from './messages';
import { refusalOf } from './refusal';
import type { ISegment } from './segments';
import { IPlanned, isCurrent, shifted } from './steps';
import type { IDocumentAdapter } from './sources';

function restore({ source, text }: ISegment): void {
  if (!source.isAlive() || !source.isEditable()) {
    return;
  }
  const current = source.text();
  if (current !== text) {
    source.apply([{ start: 0, end: current.length, text }]);
  }
}

function rollback(planned: readonly IPlanned[]): void {
  planned.forEach(({ segment }) => {
    try {
      restore(segment);
    } catch (error) {
      console.error(`${EXTENSION_ID}: undoing a partial edit failed.`, error);
    }
  });
}

function write(adapter: IDocumentAdapter, planned: readonly IPlanned[]): void {
  adapter.transact(() =>
    planned.forEach(({ segment, result }) =>
      segment.source.apply(shifted(result.edits, segment.offset))
    )
  );
}

/**
 * Applies every planned edit in one transaction. When a source throws
 * midway, the sources already written are put back to their captured text
 * before the error propagates, so a multi cell edit does not stay half
 * done. Returns the reason to refuse, or null once everything is written.
 */
export function commitPlanned(
  adapter: IDocumentAdapter,
  planned: readonly IPlanned[]
): Problem | null {
  const sources = planned.map(p => p.segment.source);
  const refusal = refusalOf(adapter, sources);
  if (refusal || !planned.every(p => isCurrent(p.segment))) {
    return refusal ?? 'stale';
  }
  try {
    write(adapter, planned);
  } catch (error) {
    rollback(planned);
    throw error;
  }
  return null;
}
