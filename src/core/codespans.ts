import type { IRange } from './range';

const BACKTICK = '`';
const NEWLINE = '\n';
const BACKSLASH = '\\';

interface IRun {
  readonly start: number;
  readonly end: number;
  readonly line: number;
}

type RunIndex = ReadonlyMap<string, readonly number[]>;

function backtickRuns(text: string): IRun[] {
  const runs: IRun[] = [];
  let line = 0;
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] === NEWLINE) {
      line += 1;
    } else if (text[at] === BACKTICK) {
      let end = at + 1;
      while (text[end] === BACKTICK) {
        end += 1;
      }
      runs.push({ start: at, end, line });
      at = end - 1;
    }
  }
  return runs;
}

function lengthKey(line: number, length: number): string {
  return `${line}:${length}`;
}

function indexRuns(runs: readonly IRun[]): RunIndex {
  const index = new Map<string, number[]>();
  runs.forEach((run, i) => {
    const key = lengthKey(run.line, run.end - run.start);
    const known = index.get(key);
    if (known) {
      known.push(i);
    } else {
      index.set(key, [i]);
    }
  });
  return index;
}

function firstAfter(indices: readonly number[], after: number): number | null {
  let low = 0;
  let high = indices.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (indices[mid] <= after) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  return low < indices.length ? indices[low] : null;
}

/*
 * A backslash before the first backtick cannot be the character the
 * pattern consumes ahead of the span, so the span then starts one backtick
 * later and the opening run is one shorter.
 */
function openerLength(text: string, run: IRun): number {
  const length = run.end - run.start;
  const escaped = run.start > 0 && text[run.start - 1] === BACKSLASH;
  return escaped ? length - 1 : length;
}

function closerFor(
  text: string,
  runs: readonly IRun[],
  index: RunIndex,
  at: number
): number | null {
  const run = runs[at];
  for (let n = openerLength(text, run); n >= 1; n -= 1) {
    const indices = index.get(lengthKey(run.line, n));
    const found = indices ? firstAfter(indices, at) : null;
    if (found !== null) {
      return found;
    }
  }
  return null;
}

function spanStart(run: IRun, escaped: boolean): number {
  if (escaped) {
    return run.start;
  }
  return Math.max(run.start - 1, 0);
}

/**
 * Ranges of the code spans JupyterLab hides from the math tokenizer,
 * found by pairing backtick runs on a line instead of with a backtracking
 * pattern, which is cubic on adversarial input. Each range includes the
 * character before the span, as that pattern does.
 */
export function codeSpanRanges(text: string): IRange[] {
  const runs = backtickRuns(text);
  const index = indexRuns(runs);
  const out: IRange[] = [];
  let consumed = 0;
  runs.forEach((run, at) => {
    if (run.start < consumed) {
      return;
    }
    const closer = closerFor(text, runs, index, at);
    if (closer !== null) {
      const escaped = openerLength(text, run) !== run.end - run.start;
      out.push({ start: spanStart(run, escaped), end: runs[closer].end });
      consumed = runs[closer].end;
    }
  });
  return out;
}
