import { CharClass, Reading, resolve } from './charclass';

const RULE_OF_THREE = 3;
const STRONG = 2;

export interface IRun {
  readonly char: string;
  readonly length: number;
  readonly scope: number;
  readonly before: CharClass;
  readonly after: CharClass;
}

export interface IDelimiter {
  readonly index: number;
  readonly char: string;
  readonly length: number;
  readonly opens: boolean;
  readonly closes: boolean;
  count: number;
}

/** CommonMark 6.2: left and right flanking, plus the stricter `_` rules. */
export function delimiter(
  run: IRun,
  index: number,
  reading: Reading
): IDelimiter {
  const before = resolve(run.before, reading);
  const after = resolve(run.after, reading);
  const left = after !== 'W' && (after !== 'P' || before !== 'A');
  const right = before !== 'W' && (before !== 'P' || after !== 'A');
  const underscore = run.char === '_';
  const opens = left && (!underscore || !right || before === 'P');
  const closes = right && (!underscore || !left || after === 'P');
  const { char, length } = run;
  return { index, char, length, opens, closes, count: length };
}

function compatible(opener: IDelimiter, closer: IDelimiter): boolean {
  if (opener.char !== closer.char || !opener.opens || opener.count === 0) {
    return false;
  }
  if (closer.char === '~') {
    return opener.count === closer.count;
  }
  const either = opener.closes || closer.opens;
  const sum = opener.length + closer.length;
  const bothMultiples =
    opener.length % RULE_OF_THREE === 0 && closer.length % RULE_OF_THREE === 0;
  return !(either && sum % RULE_OF_THREE === 0 && !bothMultiples);
}

function findOpener(
  stack: IDelimiter[],
  at: number,
  bottom: IDelimiter | undefined
): number {
  for (let i = at - 1; i >= 0 && stack[i] !== bottom; i -= 1) {
    if (compatible(stack[i], stack[at])) {
      return i;
    }
  }
  return -1;
}

function consume(
  opener: IDelimiter,
  closer: IDelimiter,
  pairs: string[]
): void {
  const use =
    closer.char === '~'
      ? closer.count
      : Math.min(opener.count, closer.count, STRONG);
  pairs.push(`${opener.index}-${closer.index}x${use}`);
  opener.count -= use;
  closer.count -= use;
}

/** Match stack[o] with stack[c]; returns where processing continues. */
function matchPair(
  stack: IDelimiter[],
  o: number,
  c: number,
  pairs: string[]
): number {
  const opener = stack[o];
  const closer = stack[c];
  consume(opener, closer, pairs);
  stack.splice(o + 1, c - o - 1);
  let position = o + 1;
  if (opener.count === 0) {
    stack.splice(o, 1);
    position = o;
  }
  if (closer.count === 0) {
    stack.splice(position, 1);
  }
  return position;
}

function bottomKey(closer: IDelimiter): string {
  return `${closer.char}${closer.opens}${closer.length % RULE_OF_THREE}`;
}

/** Records that no opener exists below `at`; returns where to continue. */
function dismissCloser(
  stack: IDelimiter[],
  at: number,
  bottoms: Map<string, IDelimiter | undefined>,
  key: string
): number {
  bottoms.set(key, stack[at - 1]);
  if (stack[at].opens) {
    return at + 1;
  }
  stack.splice(at, 1);
  return at;
}

/** CommonMark's "process emphasis" over one scope, as matched pairs. */
export function processEmphasis(stack: IDelimiter[]): string[] {
  const pairs: string[] = [];
  const bottoms = new Map<string, IDelimiter | undefined>();
  let at = 0;
  while (at < stack.length) {
    const closer = stack[at];
    if (!closer.closes) {
      at += 1;
      continue;
    }
    const key = bottomKey(closer);
    const opener = findOpener(stack, at, bottoms.get(key));
    at =
      opener >= 0
        ? matchPair(stack, opener, at, pairs)
        : dismissCloser(stack, at, bottoms, key);
  }
  return pairs;
}
