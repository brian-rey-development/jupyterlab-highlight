export interface IEdit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** Index pairs (a, b) of elements matched by a shortest edit script. */
export type Matches = ReadonlyArray<readonly [number, number]>;

export const DEFAULT_MAX_EDIT_DISTANCE = 4000;

function commonPrefix<T>(a: readonly T[], b: readonly T[]): number {
  let length = 0;
  while (length < a.length && length < b.length && a[length] === b[length]) {
    length += 1;
  }
  return length;
}

function commonSuffix<T>(
  a: readonly T[],
  b: readonly T[],
  prefix: number
): number {
  let length = 0;
  while (
    length < a.length - prefix &&
    length < b.length - prefix &&
    a[a.length - 1 - length] === b[b.length - 1 - length]
  ) {
    length += 1;
  }
  return length;
}

function snake<T>(
  a: readonly T[],
  b: readonly T[],
  x: number,
  y: number
): number {
  while (x < a.length && y < b.length && a[x] === b[y]) {
    x += 1;
    y += 1;
  }
  return x;
}

function forward<T>(
  a: readonly T[],
  b: readonly T[],
  maxD: number
): Int32Array[] | null {
  const offset = a.length + b.length + 1;
  const v = new Int32Array(2 * offset + 1);
  const trace: Int32Array[] = [];
  for (let d = 0; d <= maxD; d += 1) {
    trace.push(v.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      const down =
        k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]);
      const x0 = down ? v[offset + k + 1] : v[offset + k - 1] + 1;
      const x = snake(a, b, x0, x0 - k);
      v[offset + k] = x;
      if (x >= a.length && x - k >= b.length) {
        return trace;
      }
    }
  }
  return null;
}

function backtrack<T>(
  a: readonly T[],
  b: readonly T[],
  trace: Int32Array[]
): Array<[number, number]> {
  const pairs: Array<[number, number]> = [];
  let x = a.length;
  let y = b.length;
  for (let d = trace.length - 1; d >= 0; d -= 1) {
    const v = trace[d];
    const at = (k: number) => v[k + d + 1];
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const prevK = down ? k + 1 : k - 1;
    const prevX = d === 0 ? 0 : at(prevK);
    const prevY = d === 0 ? 0 : prevX - prevK;
    while (x > prevX && y > prevY) {
      pairs.push([--x, --y]);
    }
    x = prevX;
    y = prevY;
  }
  return pairs.reverse();
}

/**
 * Myers' O((N+M)D) diff. Returns null when more than `maxD` insertions
 * and deletions would be needed, which callers treat as "too different".
 */
export function matchSequences<T>(
  a: readonly T[],
  b: readonly T[],
  maxD = DEFAULT_MAX_EDIT_DISTANCE
): Matches | null {
  const prefix = commonPrefix(a, b);
  const suffix = commonSuffix(a, b, prefix);
  const midA = a.slice(prefix, a.length - suffix);
  const midB = b.slice(prefix, b.length - suffix);
  const trace = forward(midA, midB, maxD);
  if (trace === null) {
    return null;
  }
  const head = Array.from({ length: prefix }, (_, i) => [i, i] as const);
  const middle = backtrack(midA, midB, trace).map(
    ([x, y]) => [x + prefix, y + prefix] as const
  );
  const tail = Array.from(
    { length: suffix },
    (_, i) => [a.length - suffix + i, b.length - suffix + i] as const
  );
  return [...head, ...middle, ...tail];
}

function isLowSurrogate(text: string, at: number): boolean {
  const code = text.charCodeAt(at);
  return code >= 0xdc00 && code <= 0xdfff;
}

/* Edits are applied to collaborative text one by one, so their bounds must
   never split a surrogate pair or an intermediate state would hold a lone
   surrogate that cannot be encoded. */
function widen(
  before: string,
  after: string,
  edit: IEdit,
  shift: number
): IEdit {
  const back = isLowSurrogate(before, edit.start) ? 1 : 0;
  const ahead = isLowSurrogate(before, edit.end) ? 1 : 0;
  const start = edit.start - back;
  const end = edit.end + ahead;
  const from = start + shift;
  return {
    start,
    end,
    text: after.slice(from, from + edit.text.length + back + ahead)
  };
}

/** Minimal edits that turn `before` into `after`, in ascending order. */
export function diffText(before: string, after: string): IEdit[] {
  const raw = rawDiff(before, after);
  let shift = 0;
  return raw.map(edit => {
    const widened = widen(before, after, edit, shift);
    shift += edit.text.length - (edit.end - edit.start);
    return widened;
  });
}

function rawDiff(before: string, after: string): IEdit[] {
  const matches =
    matchSequences(before.split(''), after.split(''), Infinity) ?? [];
  const edits: IEdit[] = [];
  let a = 0;
  let b = 0;
  for (const [x, y] of [...matches, [before.length, after.length] as const]) {
    if (x > a || y > b) {
      edits.push({ start: a, end: x, text: after.slice(b, y) });
    }
    a = x + 1;
    b = y + 1;
  }
  return edits;
}

/** Apply non-overlapping edits expressed against the same base text. */
export function applyEdits(text: string, edits: readonly IEdit[]): string {
  return [...edits]
    .sort((x, y) => y.start - x.start)
    .reduce(
      (acc, e) => acc.slice(0, e.start) + e.text + acc.slice(e.end),
      text
    );
}
