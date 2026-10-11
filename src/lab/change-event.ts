import type { IAnalysis } from '../core';
import type { IHighlightChange } from '../tokens';
import type { IPlanned } from './steps';

type PlannedChange = IPlanned['result']['changes'][number];

const NOTE_FREE_KINDS: readonly PlannedChange['kind'][] = [
  'removed',
  'note-removed'
];

/**
 * The planner reports the markup as written: no color for `==text==` and a
 * footnote identifier as note. Listeners get the color the reader sees and
 * the note markdown, read from the document as it is after the edit.
 */
export function publicChange(
  change: PlannedChange,
  path: string,
  defaultColor: string,
  after: IAnalysis
): IHighlightChange {
  const keepsNote = !NOTE_FREE_KINDS.includes(change.kind);
  const definition =
    keepsNote && change.note !== null
      ? after.definitions.get(change.note)
      : undefined;
  return {
    kind: change.kind,
    path,
    text: change.text,
    color: change.color ?? defaultColor,
    note: definition?.markdown ?? null
  };
}

const MERGES_NOTE: readonly PlannedChange['kind'][] = ['added', 'recolored'];

function absorbsNote(
  previous: IHighlightChange | undefined,
  next: IHighlightChange
): previous is IHighlightChange {
  return (
    previous !== undefined &&
    next.kind === 'note-set' &&
    previous.note === null &&
    previous.text === next.text &&
    MERGES_NOTE.includes(previous.kind)
  );
}

/**
 * A highlight created or recolored together with its note is one event of
 * the first kind that already carries the note, not an event without it
 * followed by a `note-set`.
 */
export function publicChanges(
  changes: readonly PlannedChange[],
  path: string,
  defaultColor: string,
  after: IAnalysis
): IHighlightChange[] {
  const events: IHighlightChange[] = [];
  for (const change of changes) {
    const event = publicChange(change, path, defaultColor, after);
    const previous = events[events.length - 1];
    if (absorbsNote(previous, event)) {
      events[events.length - 1] = { ...previous, note: event.note };
    } else {
      events.push(event);
    }
  }
  return events;
}
