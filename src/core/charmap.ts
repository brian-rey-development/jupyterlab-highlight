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
const TAB = '\t';
const TAB_WIDTH = 4;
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

const LINE_PREFIX = /[ \t]*(?:>[ \t]?)*[ \t]*/y;
const LINE_ENDS = new Set(['\n', '\r']);

/*
 * Quote markers and indentation at the start of a continuation line carry
 * no text. A `>` there is always a marker, as a literal one is escaped, so
 * the prefix is skipped before looking for the next character.
 */
function prefixStep(
  source: string,
  at: number,
  value: string,
  index: number
): IStep | null {
  const afterBreak =
    LINE_ENDS.has(source[at - 1] ?? '') &&
    LINE_ENDS.has(value[index - 1] ?? '');
  LINE_PREFIX.lastIndex = at;
  const length = afterBreak ? (LINE_PREFIX.exec(source)?.[0].length ?? 0) : 0;
  return length > 0 ? { spans: [], next: at + length } : null;
}

function stepAt(
  source: string,
  at: number,
  value: string,
  index: number
): IStep | null {
  const char = value[index];
  const reference =
    source[at] === '&' ? referenceStep(source, at, value, index) : null;
  return (
    prefixStep(source, at, value, index) ??
    reference ??
    escapeStep(source, at, char) ??
    literalStep(source, at, char)
  );
}

function tabStep(source: string, at: number, value: string, index: number) {
  if (source[at] !== TAB || value[index] !== ' ') {
    return null;
  }
  let count = 0;
  while (count < TAB_WIDTH && value[index + count] === ' ') {
    count += 1;
  }
  const span = { start: at, end: at + 1, literal: true };
  return { spans: Array.from({ length: count }, () => span), next: at + 1 };
}

function mapWith(
  within: IRange,
  length: number,
  stepOf: (at: number, index: number) => IStep | null
): ICharSpan[] | null {
  const spans: ICharSpan[] = [];
  let at = within.start;
  while (spans.length < length) {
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
  return mapWith(within, value.length, (at, index) =>
    stepAt(source, at, value, index)
  );
}

function literalMap(
  source: string,
  within: IRange,
  value: string,
  skipped: number
): ICharSpan[] | null {
  const spans = mapWith(within, value.length - skipped, (at, index) => {
    const char = value[index + skipped];
    return (
      literalStep(source, at, char) ??
      tabStep(source, at, value, index + skipped)
    );
  });
  const virtual = { start: within.start, end: within.start, literal: false };
  return spans && [...Array.from({ length: skipped }, () => virtual), ...spans];
}

/*
 * A tab that a container marker only partly consumes shows up in the node
 * value as spaces: those after the marker belong to the node but sit before
 * its first source offset, so they map to an empty span at its start.
 */
function leadingSpaces(value: string): number {
  let count = 0;
  while (count < TAB_WIDTH - 1 && value[count] === ' ') {
    count += 1;
  }
  return count;
}

/**
 * Like `mapValue` for values that are literal source text, such as code,
 * where `&amp;` and `\d` mean exactly what they say. Null when the value
 * cannot be found in order inside `within`.
 */
export function mapLiteral(
  source: string,
  within: IRange,
  value: string
): ICharSpan[] | null {
  for (let skipped = 0; skipped <= leadingSpaces(value); skipped += 1) {
    const spans = literalMap(source, within, value, skipped);
    if (spans !== null) {
      return spans;
    }
  }
  return null;
}
