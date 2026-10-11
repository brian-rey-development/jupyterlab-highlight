import { codeSpanRanges } from './codespans';
import { fencedRanges } from './fences';
import { IRange } from './range';

/*
 * JupyterLab hides math from the markdown parser before rendering
 * (`removeMath` in @jupyterlab/rendermime). Highlight markers must never be
 * recognised or inserted inside those spans, otherwise the rendered output
 * would split a formula. This mirrors that tokenizer but reports source
 * ranges instead of rewriting the text.
 */
const MATH_SPLIT =
  /(\$\$?|\\(?:begin|end)\{[a-z]*\*?\}|\\[{}$]|[{}]|(?:\n\s*)+|@@\d+@@|\\\\(?:\(|\)|\[|\]))/gi;
const PARAGRAPH_BREAK = /\n[^\n\r\u2028\u2029]*\r?\n/;
const LONE_CR = /\r(?!\n)/g;
const MASK = '\u0002';
const BEGIN_LENGTH = '\\begin'.length;

interface IToken {
  readonly value: string;
  readonly start: number;
  readonly end: number;
}

interface IState {
  start: number | null;
  end: string | null;
  last: number | null;
  braces: number;
}

/*
 * Same masking as JupyterLab. Every `$` inside a fenced block or a code
 * span match (including the character matched before the span) stops
 * acting as a math delimiter. Masking keeps offsets unchanged.
 */
function maskDollars(text: string): string {
  return text.replace(/\$/g, MASK);
}

function maskRanges(text: string, ranges: readonly IRange[]): string {
  const parts: string[] = [];
  let at = 0;
  for (const range of ranges) {
    parts.push(text.slice(at, range.start));
    parts.push(maskDollars(text.slice(range.start, range.end)));
    at = range.end;
  }
  parts.push(text.slice(at));
  return parts.join('');
}

function maskCode(text: string): string {
  if (!text.includes('`') && !text.includes('~~~')) {
    return text;
  }
  const fenced = maskRanges(text, fencedRanges(text));
  return maskRanges(fenced, codeSpanRanges(fenced));
}

/* removeMath turns a lone carriage return into a line break only after it
   has masked code, so masking sees the original and splitting the break. */
function tokenize(text: string): IToken[] {
  const split = maskCode(text).replace(LONE_CR, '\n');
  return [...split.matchAll(MATH_SPLIT)].map(match => {
    const start = match.index ?? 0;
    return { value: match[0], start, end: start + match[0].length };
  });
}

function closingDelimiter(value: string): string | null {
  if (value === '$' || value === '$$') {
    return value;
  }
  if (value === '\\\\(' || value === '\\\\[') {
    return value.endsWith('(') ? '\\\\)' : '\\\\]';
  }
  const isBegin = value.slice(1, BEGIN_LENGTH) === 'begin';
  return isBegin ? `\\end${value.slice(BEGIN_LENGTH)}` : null;
}

function reset(state: IState): void {
  state.start = null;
  state.end = null;
  state.last = null;
  state.braces = 0;
}

function emit(tokens: IToken[], from: number, to: number, out: IRange[]): void {
  out.push({ start: tokens[from].start, end: tokens[to].end });
}

function closeMath(
  tokens: IToken[],
  index: number,
  state: IState,
  out: IRange[]
): void {
  if (state.braces) {
    state.last = index;
    return;
  }
  emit(tokens, state.start ?? index, index, out);
  reset(state);
}

function breakParagraph(
  tokens: IToken[],
  index: number,
  state: IState,
  out: IRange[]
): number {
  const resumeAt = state.last ?? index;
  if (state.last !== null) {
    emit(tokens, state.start ?? index, state.last, out);
  }
  reset(state);
  return resumeAt;
}

function insideMath(
  tokens: IToken[],
  index: number,
  state: IState,
  out: IRange[]
): number {
  const value = tokens[index].value;
  if (value === state.end) {
    closeMath(tokens, index, state, out);
  } else if (PARAGRAPH_BREAK.test(value)) {
    return breakParagraph(tokens, index, state, out);
  } else if (value === '{') {
    state.braces += 1;
  } else if (value === '}' && state.braces) {
    state.braces -= 1;
  }
  return index;
}

function step(
  tokens: IToken[],
  index: number,
  state: IState,
  out: IRange[]
): number {
  const value = tokens[index].value;
  if (value.startsWith('@@')) {
    emit(tokens, index, index, out);
    return index;
  }
  if (state.start !== null) {
    return insideMath(tokens, index, state, out);
  }
  const end = closingDelimiter(value);
  if (end !== null) {
    Object.assign(state, { start: index, end, last: null, braces: 0 });
  }
  return index;
}

export function findMathRanges(text: string): IRange[] {
  const tokens = tokenize(text);
  const state: IState = { start: null, end: null, last: null, braces: 0 };
  const out: IRange[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    index = step(tokens, index, state, out);
  }
  if (state.start !== null && state.last !== null) {
    emit(tokens, state.start, state.last, out);
  }
  return out;
}
