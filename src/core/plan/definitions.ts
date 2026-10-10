import type { IEdit } from '../diff';
import type { IAnalysis } from '../model';
import { serializeDefinition } from '../notes';
import type { IRange } from '../range';
import { HORIZONTAL_SPACE, normalizeLabel, WHITESPACE } from '../syntax';
import { definitionRanges } from '../noteindex';

const REFERENCE_TEXT = /\[\^([^\]\s]{1,200})\]/g;

/** End of the last line's text, keeping its trailing spaces before the gap. */
function insertionPoint(source: string): number {
  let end = source.length;
  while (end > 0 && WHITESPACE.test(source[end - 1])) {
    end -= 1;
  }
  while (end < source.length && HORIZONTAL_SPACE.has(source[end])) {
    end += 1;
  }
  return end;
}

function separatorFor(source: string): string {
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  return eol + eol;
}

/** Edit adding a definition after the last block of the document. */
export function appendDefinition(
  source: string,
  label: string,
  markdown: string
): IEdit {
  const at = insertionPoint(source);
  return {
    start: at,
    end: at,
    text: separatorFor(source) + serializeDefinition(label, markdown)
  };
}

function precedingGap(source: string, defStart: number): number {
  let start = defStart;
  while (start > 0 && WHITESPACE.test(source[start - 1])) {
    start -= 1;
  }
  return start;
}

function afterLineSpaces(source: string, from: number, limit: number): number {
  let start = from;
  while (start < limit && HORIZONTAL_SPACE.has(source[start])) {
    start += 1;
  }
  return start;
}

/**
 * Edit deleting a definition together with the blank lines that separate
 * it from the previous block, which is exactly what adding a note inserts.
 * Trailing spaces of the previous line belong to the author and stay.
 */
export function definitionRemoval(source: string, range: IRange): IEdit {
  const gap = precedingGap(source, range.start);
  if (gap > 0) {
    const start = afterLineSpaces(source, gap, range.start);
    return { start, end: range.end, text: '' };
  }
  let end = range.end;
  while (end < source.length && WHITESPACE.test(source[end])) {
    end += 1;
  }
  return { start: range.start, end, text: '' };
}

function referenceCount(analysis: IAnalysis, id: string): number {
  return analysis.referenceCounts.get(id) ?? 0;
}

/** Identifiers left without any reference once `removed` references go. */
function releasedIdentifiers(
  analysis: IAnalysis,
  removed: readonly string[]
): Set<string> {
  const counts = new Map<string, number>();
  removed.forEach(id => counts.set(id, (counts.get(id) ?? 0) + 1));
  return new Set(
    [...counts]
      .filter(([id, n]) => referenceCount(analysis, id) <= n)
      .map(([id]) => id)
  );
}

/**
 * Edits deleting the definitions that no reference keeps alive once the
 * references in `removed` go. A label defined twice loses both copies,
 * otherwise the second would take over and keep the note alive.
 */
export function releasedDefinitionEdits(
  analysis: IAnalysis,
  removed: readonly string[]
): IEdit[] {
  const released = releasedIdentifiers(analysis, removed);
  return definitionRanges(analysis, released).map(range =>
    definitionRemoval(analysis.source, range)
  );
}

/** Labels a new note must avoid: defined, referenced or merely written. */
export function takenLabels(analysis: IAnalysis): Set<string> {
  const written = [...analysis.source.matchAll(REFERENCE_TEXT)].map(m =>
    normalizeLabel(m[1])
  );
  return new Set([
    ...analysis.definitions.keys(),
    ...analysis.referenceCounts.keys(),
    ...written
  ]);
}
