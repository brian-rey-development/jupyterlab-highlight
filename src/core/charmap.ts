import { decodeNamedCharacterReference } from 'decode-named-character-reference';
import { appendAll } from './list';
import { IRange } from './range';

/**
 * Where one character of a decoded mdast value comes from in the source.
 * `literal` is false when the character was produced by a backslash
 * escape or a character reference, so it can never act as syntax.
 */
export interface ICharSpan {
  readonly start: number;
  readonly end: number;
  readonly literal: boolean;
}

const ASCII_PUNCTUATION = /^[!-/:-@[-`{-~]$/;
const CHARACTER_REFERENCE =
  /^&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z][A-Za-z0-9]{0,31}));/;
const REPLACEMENT_CHARACTER = '�';
const MAX_CODE_POINT = 0x10ffff;
const MAX_REFERENCE_LENGTH = 48;
const DECIMAL = 10;
const HEXADECIMAL = 16;

interface IStep {
  readonly spans: ICharSpan[];
  readonly next: number;
}

function decodeNumeric(digits: string, radix: number): string {
  const code = parseInt(digits, radix);
  const valid = code > 0 && code <= MAX_CODE_POINT;
  return valid ? String.fromCodePoint(code) : REPLACEMENT_CHARACTER;
}

function decodeReference(match: RegExpExecArray): string | null {
  if (match[1] !== undefined) {
    return decodeNumeric(match[1], DECIMAL);
  }
  if (match[2] !== undefined) {
    return decodeNumeric(match[2], HEXADECIMAL);
  }
  const named = decodeNamedCharacterReference(match[3]);
  return named === false ? null : named;
}

/** The character reference written at `at`, decoded, or null. */
export function referenceAt(
  source: string,
  at: number
): { readonly text: string; readonly end: number } | null {
  const match = CHARACTER_REFERENCE.exec(
    source.slice(at, at + MAX_REFERENCE_LENGTH)
  );
  const text = match ? decodeReference(match) : null;
  return match && text ? { text, end: at + match[0].length } : null;
}

function referenceStep(
  source: string,
  at: number,
  value: string,
  index: number
): IStep | null {
  const reference = referenceAt(source, at);
  if (!reference || !value.startsWith(reference.text, index)) {
    return null;
  }
  const span = { start: at, end: reference.end, literal: false };
  return {
    spans: Array.from({ length: reference.text.length }, () => span),
    next: reference.end
  };
}

function escapeStep(source: string, at: number, char: string): IStep | null {
  const escaped = source[at] === '\\' && source[at + 1] === char;
  if (!escaped || !ASCII_PUNCTUATION.test(char)) {
    return null;
  }
  return { spans: [{ start: at, end: at + 2, literal: false }], next: at + 2 };
}

function literalStep(source: string, at: number, char: string): IStep | null {
  return source[at] === char
    ? { spans: [{ start: at, end: at + 1, literal: true }], next: at + 1 }
    : null;
}

function stepAt(
  source: string,
  at: number,
  value: string,
  index: number
): IStep | null {
  const char = value[index];
  if (source[at] === '&') {
    const reference = referenceStep(source, at, value, index);
    if (reference) {
      return reference;
    }
  }
  const escape = escapeStep(source, at, char);
  if (escape) {
    return escape;
  }
  return literalStep(source, at, char);
}

function mapWith(
  within: IRange,
  value: string,
  stepOf: (at: number, index: number) => IStep | null
): ICharSpan[] | null {
  const spans: ICharSpan[] = [];
  let at = within.start;
  while (spans.length < value.length) {
    if (at >= within.end) {
      return null;
    }
    const step = stepOf(at, spans.length);
    appendAll(spans, step?.spans ?? []);
    at = step ? step.next : at + 1;
  }
  return spans;
}

/**
 * Map every UTF-16 unit of `value` (an mdast node value) to the source
 * slice that produced it. Source characters that do not produce output,
 * such as container prefixes on continuation lines, are skipped.
 * Returns null when the value cannot be found in order inside `within`.
 */
export function mapValue(
  source: string,
  within: IRange,
  value: string
): ICharSpan[] | null {
  return mapWith(within, value, (at, index) =>
    stepAt(source, at, value, index)
  );
}

/**
 * Like `mapValue` for values that are literal source text, such as code,
 * where `&amp;` and `\d` mean exactly what they say.
 */
export function mapLiteral(
  source: string,
  within: IRange,
  value: string
): ICharSpan[] | null {
  return mapWith(within, value, (at, index) =>
    literalStep(source, at, value[index])
  );
}
