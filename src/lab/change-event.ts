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
