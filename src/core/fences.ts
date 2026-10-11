import type { IRange } from './range';

const BACKTICK = '`';
const TILDE = '~';
const NEWLINE = '\n';
const MIN_FENCE = 3;
const LINE_TERMINATORS = new Set([NEWLINE, '\r', ' ', ' ']);

interface ICloser {
  readonly at: number;
  readonly end: number;
}

type Closers = Map<number, ICloser[]>;

interface IFenceLine {
  readonly at: number;
  readonly char: string;
  readonly length: number;
}

function isLineStart(text: string, at: number): boolean {
  return at === 0 || LINE_TERMINATORS.has(text[at - 1]);
}

function runLength(text: string, at: number): number {
  let end = at;
  while (text[end] === text[at]) {
    end += 1;
  }
  return end - at;
}

function fenceLines(text: string): IFenceLine[] {
  const lines: IFenceLine[] = [];
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at];
    const fenced =
      (char === BACKTICK || char === TILDE) && isLineStart(text, at);
    const length = fenced ? runLength(text, at) : 0;
    if (length >= MIN_FENCE) {
      lines.push({ at, char, length });
      at += length - 1;
    }
  }
  return lines;
}

/** End of a closing fence line: backticks may trail it, nothing else. */
function closerEnd(text: string, line: IFenceLine): number | null {
  let end = line.at + line.length;
  while (text[end] === BACKTICK) {
    end += 1;
  }
  return end === text.length || LINE_TERMINATORS.has(text[end]) ? end : null;
}

function indexClosers(text: string, lines: readonly IFenceLine[]): Closers[] {
  const byChar: Record<string, Closers> = {
    [BACKTICK]: new Map(),
    [TILDE]: new Map()
  };
  for (const line of lines) {
    const end = closerEnd(text, line);
    const group = byChar[line.char];
    const known = group.get(line.length);
    if (end !== null && known) {
      known.push({ at: line.at, end });
    } else if (end !== null) {
      group.set(line.length, [{ at: line.at, end }]);
    }
  }
  return [byChar[BACKTICK], byChar[TILDE]];
}

/** Start of the content when the info string ends the line, else null. */
function contentStart(text: string, line: IFenceLine): number | null {
  for (let at = line.at + line.length; at < text.length; at += 1) {
    if (text[at] === NEWLINE) {
      return at + 1;
    }
    if (text[at] === BACKTICK) {
      return null;
    }
  }
  return null;
}

function firstAtOrAfter(list: readonly ICloser[], from: number) {
  let low = 0;
  let high = list.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (list[mid].at < from) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  return list[low] ?? null;
}

function earliest(found: ReadonlyArray<ICloser | null>): ICloser | null {
  return found.reduce<ICloser | null>(
    (best, next) => (next && (!best || next.at < best.at) ? next : best),
    null
  );
}

function closerFor(
  closers: Closers,
  char: string,
  length: number,
  from: number
): ICloser | null {
  if (char === TILDE) {
    return firstAtOrAfter(closers.get(length) ?? [], from);
  }
  const lengths = [...closers.keys()].filter(m => m >= length);
  return earliest(lengths.map(m => firstAtOrAfter(closers.get(m) ?? [], from)));
}

function lengthsToTry(line: IFenceLine): number[] {
  const count = line.char === TILDE ? line.length - MIN_FENCE + 1 : 1;
  return Array.from({ length: count }, (_, i) => line.length - i);
}

/**
 * Ranges JupyterLab masks as fenced code: a fence at the start of a line,
 * an info string without backticks, and the first later line holding the
 * same fence. A tilde fence may close with a shorter fence, because the
 * rest of the opening run then counts as its info string. Found by
 * indexing the fence lines once, because the equivalent pattern rescans
 * the rest of the text for every opener that never closes.
 */
export function fencedRanges(text: string): IRange[] {
  const lines = fenceLines(text);
  const [ticks, tildes] = indexClosers(text, lines);
  const ranges: IRange[] = [];
  let consumed = 0;
  for (const line of lines) {
    const from = line.at >= consumed ? contentStart(text, line) : null;
    const closers = line.char === TILDE ? tildes : ticks;
    for (const length of from === null ? [] : lengthsToTry(line)) {
      const closer = closerFor(closers, line.char, length, from ?? 0);
      if (closer) {
        ranges.push({ start: line.at, end: closer.end });
        consumed = closer.end;
        break;
      }
    }
  }
  return ranges;
}
