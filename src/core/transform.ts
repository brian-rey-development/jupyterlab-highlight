import { applyEdits, IEdit } from './diff';
import type { IAnalysis, IHighlight } from './model';
import { definitionRanges } from './noteindex';
import { containsRange, IRange } from './range';
import { MARKER } from './syntax';

export const MARK_CLASS = 'jp-hl';
export const DEFAULT_COLOR_CLASS = 'jp-hl-default';
export const COLOR_CLASS_PREFIX = 'jp-hl-c-';
export const HAS_NOTE_CLASS = 'jp-hl-has-note';
export const MISSING_NOTE_CLASS = 'jp-hl-note-missing';
const CLOSE_TAG = '</mark>';
const OPEN_TAG_HEAD = '<mark class="';
const OPEN_TAG_TAIL = '">';
const CLASS_NAME = '[a-z0-9 -]+';
const HIGHLIGHT_TAGS = new RegExp(
  `${OPEN_TAG_HEAD}${CLASS_NAME}${OPEN_TAG_TAIL}|${CLOSE_TAG}`,
  'g'
);
const ESCAPE = '\\';

/** Cheap test used to skip the parser for sources without any syntax. */
export function mayContainSyntax(source: string): boolean {
  return source.includes(MARKER) || source.includes('[^');
}

function colorClass(color: string | null): string {
  return color === null ? DEFAULT_COLOR_CLASS : `${COLOR_CLASS_PREFIX}${color}`;
}

function noteClass(analysis: IAnalysis, h: IHighlight): string[] {
  if (!h.note) {
    return [];
  }
  const defined = analysis.definitions.has(h.note.identifier);
  return [defined ? HAS_NOTE_CLASS : MISSING_NOTE_CLASS];
}

/**
 * Inline HTML is used because it survives JupyterLab's sanitizer (which
 * allows `mark` and `class`) and keeps markdown inside it parsed. Color
 * names are restricted to `[a-z0-9-]`, so no attribute escaping is needed.
 */
function openTag(analysis: IAnalysis, h: IHighlight): string {
  const classes = [MARK_CLASS, colorClass(h.color), ...noteClass(analysis, h)];
  return `${OPEN_TAG_HEAD}${classes.join(' ')}${OPEN_TAG_TAIL}`;
}

export function stripHighlightTags(html: string): string {
  return html.replace(HIGHLIGHT_TAGS, '');
}

function attachedDefinitions(analysis: IAnalysis): IRange[] {
  const attached = new Set(
    analysis.highlights.flatMap(h => (h.note ? [h.note.identifier] : []))
  );
  return definitionRanges(analysis, attached);
}

function orphanEscapes(analysis: IAnalysis): IEdit[] {
  const orphans = new Set(analysis.orphans.map(def => def.identifier));
  return definitionRanges(analysis, orphans).map(range => ({
    start: range.start,
    end: range.start,
    text: ESCAPE
  }));
}

function highlightEdits(analysis: IAnalysis, h: IHighlight): IEdit[] {
  const edits: IEdit[] = [
    { ...h.open, text: openTag(analysis, h) },
    { ...h.close, text: CLOSE_TAG }
  ];
  return h.note ? [...edits, { ...h.note.ref, text: '' }] : edits;
}

/**
 * Markdown to hand to JupyterLab's own renderer. Highlight markers become
 * `<mark>` tags, note references and their definitions disappear (notes
 * are shown on demand), and orphaned definitions are escaped so they stay
 * visible instead of silently turning into link definitions.
 */
export function renderSource(analysis: IAnalysis): string {
  const removed = attachedDefinitions(analysis);
  const outsideRemoved = (edit: IEdit) =>
    !removed.some(r => containsRange(r, edit));
  const edits = [
    ...removed.map(r => ({ ...r, text: '' })),
    ...analysis.highlights
      .flatMap(h => highlightEdits(analysis, h))
      .filter(outsideRemoved),
    ...orphanEscapes(analysis)
  ];
  return applyEdits(analysis.source, edits);
}
