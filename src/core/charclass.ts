import { WHITESPACE } from './syntax';
import { isLowSurrogate } from './unicode';

const ASCII_PUNCTUATION = /^[!-/:-@[-`{-}]$/;
const UNICODE_PUNCTUATION = /^\p{P}$/u;
const UNICODE_SYMBOL = /^\p{S}$/u;

/** W blank, A word, P punctuation; the rest is read differently by parsers. */
export type Resolved = 'W' | 'A' | 'P';
type Ambiguity = 'tilde' | 'backslash' | 'symbol';
export type CharClass = Resolved | Ambiguity;
export type Reading = Readonly<Record<Ambiguity, Resolved>>;

/*
 * Parsers disagree on a few characters. marked does not treat `~` as
 * punctuation, CommonMark 0.31 and newer marked treat symbols and emoji as
 * punctuation while older marked does not, and marked 4 handles a
 * backslash before a hard break specially. Every combination is checked.
 */
export const READINGS: readonly Reading[] = (['A', 'P'] as const).flatMap(
  tilde =>
    (['A', 'P'] as const).flatMap(backslash =>
      (['A', 'P'] as const).map(symbol => ({ tilde, backslash, symbol }))
    )
);

export function classify(char: string | undefined): CharClass {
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

export function resolve(c: CharClass, reading: Reading): Resolved {
  return c === 'W' || c === 'A' || c === 'P' ? c : reading[c];
}

export function codePointBefore(
  source: string,
  offset: number
): string | undefined {
  const isPair = isLowSurrogate(source, offset - 1) && offset >= 2;
  return isPair ? source.slice(offset - 2, offset) : source[offset - 1];
}

export function codePointAt(
  source: string,
  offset: number
): string | undefined {
  const code = source.codePointAt(offset);
  return code === undefined ? undefined : String.fromCodePoint(code);
}
