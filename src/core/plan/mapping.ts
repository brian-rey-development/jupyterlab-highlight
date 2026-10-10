import type { IEdit } from '../diff';

export interface IEditMapper {
  /** Map an offset; insertions at the offset push starts right. */
  readonly start: (offset: number) => number;
  /** Map an offset; insertions at the offset leave ends alone. */
  readonly end: (offset: number) => number;
}

function delta(edit: IEdit): number {
  return edit.text.length - (edit.end - edit.start);
}

function countWhile(
  edits: readonly IEdit[],
  holds: (edit: IEdit) => boolean
): number {
  let low = 0;
  let high = edits.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (holds(edits[mid])) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  return low;
}

/**
 * Offset mapping through non-overlapping edits against one base text, in
 * logarithmic time per query so large edit sets stay cheap to verify.
 */
export function editMapper(edits: readonly IEdit[]): IEditMapper {
  const sorted = [...edits].sort((a, b) => a.start - b.start || a.end - b.end);
  const shifts = [0];
  sorted.forEach(e => shifts.push(shifts[shifts.length - 1] + delta(e)));
  return {
    start: offset => offset + shifts[countWhile(sorted, e => e.end <= offset)],
    end: offset =>
      offset +
      shifts[
        countWhile(
          sorted,
          e => e.end < offset || (e.end === offset && e.start < offset)
        )
      ]
  };
}

export function mapStart(edits: readonly IEdit[], offset: number): number {
  return editMapper(edits).start(offset);
}

export function mapEnd(edits: readonly IEdit[], offset: number): number {
  return editMapper(edits).end(offset);
}
