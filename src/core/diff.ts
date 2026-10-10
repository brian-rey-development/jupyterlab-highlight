import { commonPrefix, commonSuffix, Matches, matchSequences } from './myers';

export interface IEdit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

const MAX_DIFF_DISTANCE = 2000;

interface IPoints {
  readonly chars: string[];
  readonly offsets: number[];
}

/* Diffing code points rather than UTF-16 units keeps every edit boundary
   on a character boundary, so no intermediate state holds a lone surrogate
   and edits cannot overlap inside a pair. */
function toPoints(text: string): IPoints {
  const chars = Array.from(text);
  const offsets: number[] = [];
  let at = 0;
  for (const char of chars) {
    offsets.push(at);
    at += char.length;
  }
  offsets.push(at);
  return { chars, offsets };
}

function replaceMiddle(
  a: IPoints,
  b: IPoints,
  from: readonly [number, number],
  to: readonly [number, number]
): IEdit {
  return {
    start: a.offsets[from[0]],
    end: a.offsets[to[0]],
    text: b.chars.slice(from[1], to[1]).join('')
  };
}

function shifted(
  matches: Matches,
  by: number
): Array<readonly [number, number]> {
  return matches.map(([i, j]) => [i + by, j + by] as const);
}

function editsFromMatches(
  a: IPoints,
  b: IPoints,
  matches: Matches,
  prefix: number,
  suffix: number
): IEdit[] {
  const edits: IEdit[] = [];
  let x = prefix;
  let y = prefix;
  const ends = [a.chars.length - suffix, b.chars.length - suffix] as const;
  for (const [mx, my] of [...shifted(matches, prefix), ends]) {
    if (mx > x || my > y) {
      edits.push(replaceMiddle(a, b, [x, y], [mx, my]));
    }
    x = mx + 1;
    y = my + 1;
  }
  return edits;
}

/**
 * Minimal-ish edits turning `before` into `after`: ascending, strictly
 * increasing by start, non-overlapping, and never splitting a surrogate
 * pair, so they apply safely in any order. Inputs that differ by more than
 * a bounded number of code points collapse into one replacement.
 */
export function diffText(before: string, after: string): IEdit[] {
  const a = toPoints(before);
  const b = toPoints(after);
  const prefix = commonPrefix(a.chars, b.chars);
  const suffix = commonSuffix(a.chars, b.chars, prefix);
  const midA = a.chars.slice(prefix, a.chars.length - suffix);
  const midB = b.chars.slice(prefix, b.chars.length - suffix);
  if (midA.length === 0 && midB.length === 0) {
    return [];
  }
  const matches = matchSequences(midA, midB, MAX_DIFF_DISTANCE);
  if (matches === null) {
    const to: readonly [number, number] = [
      a.chars.length - suffix,
      b.chars.length - suffix
    ];
    return [replaceMiddle(a, b, [prefix, prefix], to)];
  }
  return editsFromMatches(a, b, matches, prefix, suffix);
}

/**
 * Apply non-overlapping edits expressed against the same base text.
 * Insertions at one offset end up in reverse order of the list, the same
 * as applying them one by one from the end of the text.
 */
export function applyEdits(text: string, edits: readonly IEdit[]): string {
  const ordered = edits
    .map((edit, order) => ({ edit, order }))
    .sort((a, b) => a.edit.start - b.edit.start || b.order - a.order);
  const parts: string[] = [];
  let at = 0;
  for (const { edit } of ordered) {
    parts.push(text.slice(at, edit.start), edit.text);
    at = edit.end;
  }
  parts.push(text.slice(at));
  return parts.join('');
}
