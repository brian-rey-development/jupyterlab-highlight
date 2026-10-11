import type { IEdit } from '../diff';
import type { IAnalysis, INoteLink } from '../model';
import { detectEol, serializeDefinition } from '../notes';
import { byRange, containsRange, IRange } from '../range';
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
  const eol = detectEol(source);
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
    text:
      separatorFor(source) +
      serializeDefinition(label, markdown, detectEol(source))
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

/** Definitions with only blank space between them go as one block. */
function mergedDefinitions(source: string, ranges: readonly IRange[]) {
  const merged: IRange[] = [];
  for (const range of [...ranges].sort(byRange)) {
    const last = merged[merged.length - 1];
    const blank = last && !/\S/.test(source.slice(last.end, range.start));
    if (last && (blank || range.start < last.end)) {
      merged[merged.length - 1] = {
        start: last.start,
        end: Math.max(last.end, range.end)
      };
    } else {
      merged.push(range);
    }
  }
  return merged;
}

export function definitionRemovals(
  source: string,
  ranges: readonly IRange[]
): IEdit[] {
  return mergedDefinitions(source, ranges).map(range =>
    definitionRemoval(source, range)
  );
}

function insideAny(ranges: readonly IRange[], site: IRange): boolean {
  return ranges.some(range => containsRange(range, site));
}

function sameSite(a: IRange, b: IRange): boolean {
  return a.start === b.start && a.end === b.end;
}

function isAlive(
  site: IRange,
  removed: readonly INoteLink[],
  deleted: readonly IRange[]
): boolean {
  return (
    !removed.some(link => sameSite(link.ref, site)) && !insideAny(deleted, site)
  );
}

/**
 * Identifiers left without any reference once the `removed` references go,
 * counting that the definitions deleted for it take their own references
 * with them, which can release further identifiers in turn.
 */
function releasedIdentifiers(
  analysis: IAnalysis,
  removed: readonly INoteLink[]
): Set<string> {
  const released = new Set<string>();
  let deleted: IRange[] = [];
  for (let changed = true; changed;) {
    const next = [...analysis.referenceSites].find(
      ([id, sites]) =>
        !released.has(id) && !sites.some(s => isAlive(s, removed, deleted))
    );
    changed = next !== undefined;
    if (next) {
      released.add(next[0]);
      deleted = definitionRanges(analysis, released);
    }
  }
  return released;
}

/**
 * Edits deleting the definitions that no reference keeps alive once the
 * references in `removed` go. A label defined twice loses both copies,
 * otherwise the second would take over and keep the note alive.
 */
export function releasedDefinitionEdits(
  analysis: IAnalysis,
  removed: readonly INoteLink[]
): IEdit[] {
  const released = releasedIdentifiers(analysis, removed);
  return definitionRemovals(
    analysis.source,
    definitionRanges(analysis, released)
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
