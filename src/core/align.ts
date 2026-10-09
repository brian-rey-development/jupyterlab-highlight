import { matchSequences } from './diff';
import type { IVisibleToken } from './model';
import type { IRange } from './range';

/** A rendered character, or null for an opaque element such as typeset math. */
export type RenderedChar = string | null;

const OPAQUE_KEY = '\u0000';
const WHITESPACE = /\s/;

interface IKeyed {
  readonly keys: string[];
  readonly indices: number[];
}

function keyed<T>(
  items: readonly T[],
  keyOf: (item: T) => string | null
): IKeyed {
  const keys: string[] = [];
  const indices: number[] = [];
  items.forEach((item, index) => {
    const key = keyOf(item);
    if (key !== null) {
      keys.push(key);
      indices.push(index);
    }
  });
  return { keys, indices };
}

function renderedKey(char: RenderedChar): string | null {
  if (char === null) {
    return OPAQUE_KEY;
  }
  return WHITESPACE.test(char) ? null : char;
}

function visibleKey(token: IVisibleToken): string | null {
  if (token.kind === 'opaque') {
    return OPAQUE_KEY;
  }
  return WHITESPACE.test(token.char) ? null : token.char;
}

/**
 * Align rendered characters with the analysis' visible tokens using a
 * shortest edit script over non blank characters. Repeated phrases are
 * handled naturally because the alignment is positional, not a search.
 * Returns, per rendered index, the matching visible token index or -1.
 */
export function alignRendered(
  rendered: readonly RenderedChar[],
  visible: readonly IVisibleToken[],
  maxDistance?: number
): Int32Array | null {
  const a = keyed(rendered, renderedKey);
  const b = keyed(visible, visibleKey);
  const matches = matchSequences(a.keys, b.keys, maxDistance);
  if (matches === null) {
    return null;
  }
  const map = new Int32Array(rendered.length).fill(-1);
  matches.forEach(([x, y]) => (map[a.indices[x]] = b.indices[y]));
  return map;
}

export type MappingFailure = 'blank' | 'unmatched';

function firstMatched(
  rendered: readonly RenderedChar[],
  map: Int32Array,
  indices: Iterable<number>
): number | MappingFailure {
  for (const index of indices) {
    if (rendered[index] !== null && WHITESPACE.test(rendered[index] ?? '')) {
      continue;
    }
    return map[index] >= 0 ? map[index] : 'unmatched';
  }
  return 'blank';
}

function* ascending(from: number, to: number): Generator<number> {
  for (let i = from; i <= to; i += 1) {
    yield i;
  }
}

function* descending(from: number, to: number): Generator<number> {
  for (let i = to; i >= from; i -= 1) {
    yield i;
  }
}

/**
 * Source range covered by the rendered characters `first..last`
 * (inclusive). Blank characters at either end are ignored; the outermost
 * non blank characters must both be matched, otherwise mapping fails.
 */
export function mapRenderedRange(
  rendered: readonly RenderedChar[],
  map: Int32Array,
  visible: readonly IVisibleToken[],
  first: number,
  last: number
): IRange | MappingFailure {
  const start = firstMatched(rendered, map, ascending(first, last));
  const end = firstMatched(rendered, map, descending(first, last));
  if (typeof start === 'string') {
    return start;
  }
  if (typeof end === 'string') {
    return end;
  }
  return { start: visible[start].start, end: visible[end].end };
}
