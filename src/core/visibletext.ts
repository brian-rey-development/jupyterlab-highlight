import type { VisibleToken } from './model';
import type { IRange } from './range';

const LINE_BREAK = /[\r\n]/;

function firstStartingAt(tokens: readonly VisibleToken[], at: number) {
  let low = 0;
  let high = tokens.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (tokens[mid].start < at) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  return low;
}

function startsNewLine(
  source: string,
  previousEnd: number,
  token: VisibleToken
): boolean {
  return (
    previousEnd >= 0 &&
    token.start > previousEnd &&
    LINE_BREAK.test(source.slice(previousEnd, token.start))
  );
}

function charsWithin(
  tokens: readonly VisibleToken[],
  within: IRange
): Array<VisibleToken & { kind: 'char' }> {
  const out: Array<VisibleToken & { kind: 'char' }> = [];
  for (
    let i = firstStartingAt(tokens, within.start);
    i < tokens.length;
    i += 1
  ) {
    const token = tokens[i];
    if (token.start >= within.end) {
      break;
    }
    if (token.kind === 'char' && token.end <= within.end) {
      out.push(token);
    }
  }
  return out;
}

/**
 * Text of the tokens inside `within`, whitespace collapsed. A hard break
 * leaves no token of its own, so a line break in the source between two
 * characters counts as the space the reader sees there.
 */
export function visibleText(
  tokens: readonly VisibleToken[],
  within: IRange,
  source: string
): string {
  const text = charsWithin(tokens, within).map((token, i, chars) => {
    const before = i > 0 ? chars[i - 1].end : -1;
    return (startsNewLine(source, before, token) ? ' ' : '') + token.char;
  });
  return text.join('').replace(/\s+/g, ' ').trim();
}
