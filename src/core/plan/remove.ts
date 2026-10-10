import type { IEdit } from '../diff';
import type { IAnalysis, IHighlight, INoteDefinition } from '../model';
import { IRange, overlaps } from '../range';
import { wholeRange } from './highlight';
import { fail, IChange, PlanResult, succeed } from './result';
import { verifyEdit } from './verify';

const WHITESPACE = /\s/;

const HORIZONTAL_SPACE = new Set([' ', '\t']);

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
export function definitionRemoval(source: string, def: INoteDefinition): IEdit {
  const gap = precedingGap(source, def.range.start);
  if (gap > 0) {
    const start = afterLineSpaces(source, gap, def.range.start);
    return { start, end: def.range.end, text: '' };
  }
  let end = def.range.end;
  while (end < source.length && WHITESPACE.test(source[end])) {
    end += 1;
  }
  return { start: def.range.start, end, text: '' };
}

/** Definitions left without any reference once `removed` references go. */
export function releasedDefinitions(
  analysis: IAnalysis,
  removed: readonly string[]
): INoteDefinition[] {
  const counts = new Map<string, number>();
  removed.forEach(id => counts.set(id, (counts.get(id) ?? 0) + 1));
  return [...counts]
    .filter(([id, n]) => (analysis.referenceCounts.get(id) ?? 0) <= n)
    .flatMap(([id]) => {
      const def = analysis.definitions.get(id);
      return def ? [def] : [];
    });
}

function syntaxEdits(h: IHighlight): IEdit[] {
  const ranges: IRange[] = [h.open, h.close, ...(h.note ? [h.note.ref] : [])];
  return ranges.map(r => ({ start: r.start, end: r.end, text: '' }));
}

function removalChange(h: IHighlight): IChange {
  return {
    kind: 'removed',
    text: h.text,
    color: h.color,
    note: h.note?.identifier ?? null
  };
}

function removalEdits(
  analysis: IAnalysis,
  targets: readonly IHighlight[]
): IEdit[] {
  const notes = targets.flatMap(h => (h.note ? [h.note.identifier] : []));
  return [
    ...targets.flatMap(syntaxEdits),
    ...releasedDefinitions(analysis, notes).map(d =>
      definitionRemoval(analysis.source, d)
    )
  ].sort((a, b) => a.start - b.start);
}

export function removeHighlights(
  analysis: IAnalysis,
  targets: readonly IHighlight[]
): PlanResult {
  if (targets.length === 0) {
    return fail('no-highlight');
  }
  const edits = removalEdits(analysis, targets);
  const touched = new Set(targets.map(h => h.index));
  const verified = verifyEdit(analysis, edits, touched, []);
  if (!verified) {
    return fail('unsafe-markup');
  }
  return succeed(analysis.source, verified.source, targets.map(removalChange));
}

/** Remove every highlight the selection touches, even partially. */
export function planRemove(analysis: IAnalysis, selection: IRange): PlanResult {
  const touched = analysis.highlights.filter(h =>
    overlaps(wholeRange(h), selection)
  );
  return removeHighlights(analysis, touched);
}

export function planRemoveAt(analysis: IAnalysis, index: number): PlanResult {
  const target = analysis.highlights[index];
  return target
    ? removeHighlights(analysis, [target])
    : fail('unknown-highlight');
}

export function planDeleteDefinition(
  analysis: IAnalysis,
  identifier: string
): PlanResult {
  const def = analysis.definitions.get(identifier);
  if (!def || (analysis.referenceCounts.get(identifier) ?? 0) > 0) {
    return fail('no-note');
  }
  const edit = definitionRemoval(analysis.source, def);
  const verified = verifyEdit(analysis, [edit], new Set(), [], false);
  const gone = verified && !verified.analysis.definitions.has(identifier);
  return verified && gone
    ? succeed(analysis.source, verified.source, [])
    : fail('unsafe-markup');
}
