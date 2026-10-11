import { normalizeIdentifier } from 'micromark-util-normalize-identifier';

export const MARKER = '==';
export const MARKER_CHAR = '=';
const COLOR_SEPARATOR = ':';
export const DEFAULT_NOTE_LABEL_PREFIX = 'hl-';

export const WHITESPACE = /\s/;
export const HORIZONTAL_SPACE = new Set([' ', '\t']);

const COLOR_NAME = /^[a-z][a-z0-9-]{0,31}$/;
const COLOR_PREFIX = /^([a-z][a-z0-9-]{0,31}):(?=\S)/;
/** Longest label `isNoteLabel` accepts, prefix and counter included. */
export const MAX_NOTE_LABEL_LENGTH = 64;
const NOTE_LABEL = new RegExp(
  `^[A-Za-z0-9][A-Za-z0-9_-]{0,${MAX_NOTE_LABEL_LENGTH - 1}}$`
);
const DANGLING_REF = /^\[\^([^\]\s^]+)\](?![:([])/;

export function isColorName(value: unknown): value is string {
  return typeof value === 'string' && COLOR_NAME.test(value);
}

export function isNoteLabel(value: unknown): value is string {
  return typeof value === 'string' && NOTE_LABEL.test(value);
}

export function colorPrefixAt(text: string): { name: string; length: number } {
  const match = COLOR_PREFIX.exec(text);
  return match
    ? { name: match[1], length: match[0].length }
    : { name: '', length: 0 };
}

/**
 * Opening marker for `color`. The default color is written without a
 * prefix unless the content itself starts with something that would be
 * read back as a prefix, in which case the name is spelled out.
 */
export function openMarker(
  color: string,
  defaultColor: string,
  content: string
): string {
  const ambiguous = colorPrefixAt(content).length > 0;
  return color === defaultColor && !ambiguous
    ? MARKER
    : `${MARKER}${color}${COLOR_SEPARATOR}`;
}

export function noteReference(label: string): string {
  return `[^${label}]`;
}

export function danglingReferenceAt(text: string): string | null {
  return DANGLING_REF.exec(text)?.[1] ?? null;
}

export function normalizeLabel(label: string): string {
  return normalizeIdentifier(label).toLowerCase();
}

export function nextNoteLabel(
  prefix: string,
  taken: ReadonlySet<string>
): string {
  let counter = 1;
  while (taken.has(normalizeLabel(`${prefix}${counter}`))) {
    counter += 1;
  }
  return `${prefix}${counter}`;
}
