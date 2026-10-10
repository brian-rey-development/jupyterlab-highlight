import type { IVisibleToken } from './model';
import type { IRange } from './range';

function firstStartingAt(tokens: readonly IVisibleToken[], at: number) {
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

/** Text of the tokens inside `within`, whitespace collapsed. */
export function visibleText(
  tokens: readonly IVisibleToken[],
  within: IRange
): string {
  let text = '';
  for (
    let i = firstStartingAt(tokens, within.start);
    i < tokens.length;
    i += 1
  ) {
    const token = tokens[i];
    if (token.start >= within.end) {
      break;
    }
    text += token.kind === 'char' && token.end <= within.end ? token.char : '';
  }
  return text.replace(/\s+/g, ' ').trim();
}
