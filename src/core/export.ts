import { normalizeNote } from './notes';
import { HORIZONTAL_SPACE, MARKER, openMarker } from './syntax';

export interface IStudyItem {
  /** Highlighted content as markdown, inline formatting included. */
  readonly markdown: string;
  readonly color: string;
  /** Meaning of the color, for example "Key idea". */
  readonly label: string;
  readonly note: string | null;
  /** Optional location such as "cell 3". */
  readonly location?: string;
}

export interface IStudySheet {
  readonly title: string;
  readonly defaultColor: string;
  readonly items: readonly IStudyItem[];
  /** Text used when there is nothing to export. */
  readonly emptyText: string;
}

const NOTE_INDENT = '  ';
const LINE_BREAK = /\r?\n/;
const BACKSLASH = '\\';

function trimLeading(line: string): string {
  let start = 0;
  while (start < line.length && HORIZONTAL_SPACE.has(line[start])) {
    start += 1;
  }
  return line.slice(start);
}

/** Drops a hard break marker (backslash) and the blanks around it. */
function trimTrailing(line: string): string {
  let end = line.length;
  if (line[end - 1] === BACKSLASH) {
    end -= 1;
  }
  while (end > 0 && HORIZONTAL_SPACE.has(line[end - 1])) {
    end -= 1;
  }
  return line.slice(0, end);
}

/* Line by line rather than one global pattern, which is cubic on long
   runs of spaces. */
function inline(markdown: string): string {
  const lines = markdown.split(LINE_BREAK);
  const last = lines.length - 1;
  return lines
    .map((line, i) => {
      const head = i === 0 ? line : trimLeading(line);
      return i === last ? head : trimTrailing(head);
    })
    .join(' ')
    .trim();
}

function details(item: IStudyItem): string {
  const parts = [item.label, item.location].filter(Boolean);
  return parts.length > 0 ? ` *(${parts.join(', ')})*` : '';
}

function noteBlock(note: string | null): string[] {
  const body = note === null ? '' : normalizeNote(note);
  if (body === '') {
    return [];
  }
  const lines = body
    .split('\n')
    .map(line => (line === '' ? '' : NOTE_INDENT + line));
  return ['', ...lines];
}

function itemLines(item: IStudyItem, defaultColor: string): string[] {
  const content = inline(item.markdown);
  const open = openMarker(item.color, defaultColor, content);
  return [
    `- ${open}${content}${MARKER}${details(item)}`,
    ...noteBlock(item.note),
    ''
  ];
}

/**
 * A markdown study sheet listing highlights and their notes. Highlights
 * keep the `==text==` syntax so the sheet renders in color in JupyterLab
 * and still reads well as plain text elsewhere.
 */
export function studySheet(sheet: IStudySheet): string {
  const header = [`# ${sheet.title}`, ''];
  if (sheet.items.length === 0) {
    return [...header, sheet.emptyText, ''].join('\n');
  }
  const body = sheet.items.flatMap(item => itemLines(item, sheet.defaultColor));
  return [...header, ...body].join('\n');
}
