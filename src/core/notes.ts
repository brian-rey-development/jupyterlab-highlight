import { noteReference } from './syntax';

const CONTINUATION_INDENT = '    ';
const DEFINITION_HEAD = /^\[\^[^\]]*\]:[ \t]?/;
const LINE_BREAK = /\r\n|\r|\n/;
const DEFINITION_LIKE = /^([ \t>*+-]*)\[(?=\^[^\]\n]*\]:)/gm;
const LEADING_INDENT = /^(?: {1,4}|\t)/;

/**
 * Canonical form of a note body. Notes are compared and stored in this
 * form, so two notes that differ only in surrounding blank space are equal.
 */
export function normalizeNote(markdown: string): string {
  const lines = markdown.split(LINE_BREAK).map(line => line.trimEnd());
  while (lines.length > 0 && lines[0].trim() === '') {
    lines.shift();
  }
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  if (lines.length > 0) {
    lines[0] = lines[0].trimStart();
  }
  return lines.join('\n');
}

/**
 * Escape lines that would parse as a footnote definition, so a note body
 * can never add a definition of its own.
 */
export function neutralizeDefinitions(markdown: string): string {
  return markdown.replace(DEFINITION_LIKE, '$1\\[');
}

export function serializeDefinition(label: string, markdown: string): string {
  const [first = '', ...rest] = normalizeNote(markdown).split('\n');
  const continued = rest.map(line =>
    line === '' ? '' : `${CONTINUATION_INDENT}${line}`
  );
  return [`${noteReference(label)}: ${first}`, ...continued].join('\n');
}

/** Note body of a `[^label]: ...` definition found in the source. */
export function parseDefinitionBody(raw: string): string {
  const head = DEFINITION_HEAD.exec(raw);
  const body = head ? raw.slice(head[0].length) : raw;
  const [first = '', ...rest] = body.split(LINE_BREAK);
  const dedented = rest.map(line => line.replace(LEADING_INDENT, ''));
  return normalizeNote([first, ...dedented].join('\n'));
}
