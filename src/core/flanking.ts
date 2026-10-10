import type { Nodes } from 'mdast';
import type { IAnalysis } from './model';
import { IRange } from './range';
import { isLowSurrogate } from './unicode';
import { childrenOf, isContainer, nodeRange } from './tree';
import { MASK_ON } from './mask';

const DELIMITERS = new Set(['*', '_', '~']);
const WHITESPACE = /^\s$/u;
const ASCII_PUNCTUATION = /^[!-/:-@[-`{-}]$/;
const UNICODE_PUNCTUATION = /^\p{P}$/u;
const UNICODE_SYMBOL = /^\p{S}$/u;
const SCOPE_TYPES = new Set(['link', 'linkReference']);
const RULE_OF_THREE = 3;
const STRONG = 2;

/** W blank, A word, P punctuation; the rest is read differently by parsers. */
type Resolved = 'W' | 'A' | 'P';
type Ambiguity = 'tilde' | 'backslash' | 'symbol';
type CharClass = Resolved | Ambiguity;
type Reading = Readonly<Record<Ambiguity, Resolved>>;

/*
 * Parsers disagree on a few characters. marked does not treat `~` as
 * punctuation, CommonMark 0.31 and newer marked treat symbols and emoji as
 * punctuation while older marked does not, and marked 4 handles a
 * backslash before a hard break specially. Every combination is checked.
 */
const READINGS: readonly Reading[] = (['A', 'P'] as const).flatMap(tilde =>
  (['A', 'P'] as const).flatMap(backslash =>
    (['A', 'P'] as const).map(symbol => ({ tilde, backslash, symbol }))
  )
);

interface IRun {
  readonly char: string;
  readonly length: number;
  readonly scope: number;
  readonly before: CharClass;
  readonly after: CharClass;
}

interface IDelimiter {
  readonly index: number;
  readonly char: string;
  readonly length: number;
  readonly opens: boolean;
  readonly closes: boolean;
  count: number;
}

function classify(char: string | undefined): CharClass {
  if (char === undefined || WHITESPACE.test(char)) {
    return 'W';
  }
  if (char === '~') {
    return 'tilde';
  }
  if (char === '\\') {
    return 'backslash';
  }
  if (ASCII_PUNCTUATION.test(char) || UNICODE_PUNCTUATION.test(char)) {
    return 'P';
  }
  return UNICODE_SYMBOL.test(char) ? 'symbol' : 'A';
}

function resolve(c: CharClass, reading: Reading): Resolved {
  return c === 'W' || c === 'A' || c === 'P' ? c : reading[c];
}

function codePointBefore(source: string, offset: number): string | undefined {
  const isPair = isLowSurrogate(source, offset - 1) && offset >= 2;
  return isPair ? source.slice(offset - 2, offset) : source[offset - 1];
}

function codePointAt(source: string, offset: number): string | undefined {
  const code = source.codePointAt(offset);
  return code === undefined ? undefined : String.fromCodePoint(code);
}

function collectScopes(node: Nodes, out: IRange[]): void {
  if (isContainer(node) || SCOPE_TYPES.has(node.type)) {
    out.push(nodeRange(node));
  }
  childrenOf(node).forEach(child => collectScopes(child, out));
}

/** Index of the innermost container or link holding `offset`, or -1. */
function scopeOf(scopes: readonly IRange[], offset: number): number {
  let best = -1;
  scopes.forEach((s, i) => {
    const inside = s.start <= offset && offset < s.end;
    best = inside && (best < 0 || s.start >= scopes[best].start) ? i : best;
  });
  return best;
}

function isRunChar(
  analysis: IAnalysis,
  offset: number,
  atoms: readonly IRange[]
): boolean {
  const source = analysis.source;
  return (
    DELIMITERS.has(source[offset]) &&
    source[offset - 1] !== '\\' &&
    analysis.hidden[offset] !== MASK_ON &&
    !atoms.some(a => a.start <= offset && offset < a.end)
  );
}

function runEnd(
  analysis: IAnalysis,
  start: number,
  atoms: readonly IRange[]
): number {
  let end = start + 1;
  while (
    analysis.source[end] === analysis.source[start] &&
    isRunChar(analysis, end, atoms)
  ) {
    end += 1;
  }
  return end;
}

function buildRun(
  source: string,
  scopes: readonly IRange[],
  at: number,
  end: number
): IRun {
  return {
    char: source[at],
    length: end - at,
    scope: scopeOf(scopes, at),
    before: classify(codePointBefore(source, at)),
    after: classify(codePointAt(source, end))
  };
}

function scopesIn(tree: Nodes): IRange[] {
  const scopes: IRange[] = [];
  collectScopes(tree, scopes);
  return scopes;
}

function collectRuns(analysis: IAnalysis): IRun[] {
  const atoms = analysis.atoms.filter(a => a.end > a.start);
  const scopes = scopesIn(analysis.tree);
  const runs: IRun[] = [];
  for (let at = 0; at < analysis.source.length; at += 1) {
    if (isRunChar(analysis, at, atoms)) {
      const end = runEnd(analysis, at, atoms);
      runs.push(buildRun(analysis.source, scopes, at, end));
      at = end - 1;
    }
  }
  return runs;
}

/** CommonMark 6.2: left and right flanking, plus the stricter `_` rules. */
function delimiter(run: IRun, index: number, reading: Reading): IDelimiter {
  const before = resolve(run.before, reading);
  const after = resolve(run.after, reading);
  const left = after !== 'W' && (after !== 'P' || before !== 'A');
  const right = before !== 'W' && (before !== 'P' || after !== 'A');
  const underscore = run.char === '_';
  const opens = left && (!underscore || !right || before === 'P');
  const closes = right && (!underscore || !left || after === 'P');
  return {
    index,
    char: run.char,
    length: run.length,
    opens,
    closes,
    count: run.length
  };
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
function processEmphasis(stack: IDelimiter[]): string[] {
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

function pairingsFor(runs: readonly IRun[], reading: Reading): string {
  const scopes = new Map<number, IDelimiter[]>();
  runs.forEach((run, i) => {
    if (run.scope >= 0) {
      scopes.set(run.scope, [
        ...(scopes.get(run.scope) ?? []),
        delimiter(run, i, reading)
      ]);
    }
  });
  return [...scopes.values()].flatMap(processEmphasis).sort().join(',');
}

/**
 * Every emphasis delimiter run (character and length) and how runs pair
 * up under every reading of the characters parsers disagree on. Equal
 * signatures before and after an edit prove that bold, italic and
 * strikethrough parse the same in all of those parsers.
 */
export function delimiterRunSignature(analysis: IAnalysis): string {
  const runs = collectRuns(analysis);
  const shape = runs.map(r => `${r.char}${r.length}`).join(' ');
  const pairings = READINGS.map(reading => pairingsFor(runs, reading));
  return `${shape}|${pairings.join('|')}`;
}
