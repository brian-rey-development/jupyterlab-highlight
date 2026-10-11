import type { IEdit } from '../core';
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

function inBounds(edits: readonly IEdit[], length: number): boolean {
  let floor = 0;
  return edits.every(({ start, end }) => {
    const valid = start >= floor && end >= start && end <= length;
    floor = end;
    return valid;
  });
}

function validate(planned: readonly IPlanned[]): void {
  const invalid = planned.some(({ segment, result }) => {
    const length = segment.source.text().length;
    return !inBounds(shifted(result.edits, segment.offset), length);
  });
  if (invalid) {
    throw new Error(`${EXTENSION_ID}: a planned edit does not fit its cell.`);
  }
}

function write(adapter: IDocumentAdapter, planned: readonly IPlanned[]): void {
  const failures: unknown[] = [];
  adapter.transact(() => {
    try {
      planned.forEach(({ segment, result }) =>
        segment.source.apply(shifted(result.edits, segment.offset))
      );
    } catch (error) {
      rollback(planned);
      failures.push(error);
    }
  });
  if (failures.length > 0) {
    throw failures[0];
  }
}

/**
 * Applies every planned edit as one unit. Every edit is checked against its
 * cell before anything is written, and the writes share one adapter
 * transaction, so the shared model records a single undoable change. Should
 * a write still throw, the restore of every touched cell runs inside that
 * same transaction, the cells end byte identical to how they began, and the
 * original error propagates. Returns the reason to refuse, or null once
 * everything is written.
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
  validate(planned);
  write(adapter, planned);
  return null;
}
