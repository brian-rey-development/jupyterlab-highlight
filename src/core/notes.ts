import { noteReference } from './syntax';

const CONTINUATION_INDENT = '    ';
const DEFINITION_HEAD = /^\[\^[^\]]*\]:[ \t]?/;
const LINE_BREAK = /\r\n|\r|\n/;
const CONTAINER_PREFIX = '(?:[ \\t>*+-]|\\d{1,9}[.)])*';
const DEFINITION_LIKE = new RegExp(
  `^(${CONTAINER_PREFIX})\\[(?=[^\\]\\n]*\\]:)`
);
const FENCE_LINE = new RegExp(`^${CONTAINER_PREFIX}(\`{3,}|~{3,})(.*)$`);
const PREFIX = new RegExp(`^${CONTAINER_PREFIX}`);
const INDENT_COLUMNS = 4;
const MARKER_CHAR = /[^ \t]/;
const LEADING_INDENT = /^(?: {1,4}|\t)/;

/**
 * Canonical form of a note body. Notes are compared and stored in this
 * form, so two notes that differ only in surrounding blank space are equal.
 */
export function normalizeNote(markdown: string): string {
  const lines = markdown
    .split(LINE_BREAK)
    .map(line => (line.trim() === '' ? '' : line));
  const first = lines.findIndex(line => line !== '');
  if (first < 0) {
    return '';
  }
  let last = lines.length - 1;
  while (lines[last] === '') {
    last -= 1;
  }
  const kept = lines.slice(first, last + 1);
  kept[0] = kept[0].trimStart();
  kept[kept.length - 1] = kept[kept.length - 1].trimEnd();
  return kept.join('\n');
}

export function detectEol(source: string): string {
  return source.includes('\r\n') ? '\r\n' : '\n';
}

interface IScan {
  readonly fence: string | null;
  readonly inContainer: boolean;
}

function closesFence(line: string, fence: string): boolean {
  const match = FENCE_LINE.exec(line);
  const closing = match !== null && match[2].trim() === '';
  return closing && match[1][0] === fence[0] && match[1].length >= fence.length;
}

function nextFence(line: string, fence: string | null): string | null {
  if (fence !== null) {
    return closesFence(line, fence) ? null : fence;
  }
  const open = FENCE_LINE.exec(line);
  return open && !open[2].includes('`') ? open[1] : null;
}

function prefixOf(line: string): string {
  return PREFIX.exec(line)?.[0] ?? '';
}

function isIndentedCode(prefix: string, scan: IScan): boolean {
  const columns = prefix.replace(/\t/g, ' '.repeat(INDENT_COLUMNS)).length;
  const bare = !MARKER_CHAR.test(prefix);
  return bare && !scan.inContainer && columns >= INDENT_COLUMNS;
}

function neutralizeLine(line: string, scan: IScan): string {
  if (scan.fence !== null) {
    return line;
  }
  return isIndentedCode(prefixOf(line), scan)
    ? line
    : line.replace(DEFINITION_LIKE, '$1\\[');
}

/**
 * Escape lines that would parse as a footnote or link reference definition,
 * so a note body can never add a definition of its own. Fenced code and
 * indented code are left alone, since nothing there is a definition.
 */
export function neutralizeDefinitions(markdown: string): string {
  let scan: IScan = { fence: null, inContainer: false };
  const out: string[] = [];
  for (const line of markdown.split('\n')) {
    out.push(neutralizeLine(line, scan));
    scan = {
      fence: nextFence(line, scan.fence),
      inContainer: scan.inContainer || MARKER_CHAR.test(prefixOf(line))
    };
  }
  return out.join('\n');
}

export function serializeDefinition(
  label: string,
  markdown: string,
  eol = '\n'
): string {
  const [first = '', ...rest] = normalizeNote(markdown).split('\n');
  const continued = rest.map(line =>
    line === '' ? '' : `${CONTINUATION_INDENT}${line}`
  );
  return [`${noteReference(label)}: ${first}`, ...continued].join(eol);
}

/** Note body of a `[^label]: ...` definition found in the source. */
export function parseDefinitionBody(raw: string): string {
  const head = DEFINITION_HEAD.exec(raw);
  const body = head ? raw.slice(head[0].length) : raw;
  const [first = '', ...rest] = body.split(LINE_BREAK);
  const dedented = rest.map(line => line.replace(LEADING_INDENT, ''));
  return normalizeNote([first, ...dedented].join('\n'));
}
