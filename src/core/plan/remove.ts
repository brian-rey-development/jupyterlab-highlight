import type { IEdit } from '../diff';
import type { IAnalysis, IHighlight } from '../model';
import { IRange, overlaps } from '../range';
import { definitionRanges } from '../noteindex';
import { definitionRemoval, releasedDefinitionEdits } from './definitions';
import { removalChange, syntaxEdits, wholeRange } from './edits';
import { fail, PlanResult, succeed } from './result';
import { verifyEdit } from './verify';

function byStart(a: IEdit, b: IEdit): number {
  return a.start - b.start;
}

function removalEdits(
  analysis: IAnalysis,
  targets: readonly IHighlight[]
): IEdit[] {
  const notes = targets.flatMap(h => (h.note ? [h.note.identifier] : []));
  return [
    ...targets.flatMap(syntaxEdits),
    ...releasedDefinitionEdits(analysis, notes)
  ].sort(byStart);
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
  if (!verified.ok) {
    return fail(verified.reason);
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
  const known = analysis.definitions.has(identifier);
  if (!known || (analysis.referenceCounts.get(identifier) ?? 0) > 0) {
    return fail('no-note');
  }
  const edits = definitionRanges(analysis, new Set([identifier])).map(range =>
    definitionRemoval(analysis.source, range)
  );
  const verified = verifyEdit(analysis, edits, new Set(), [], false);
  const gone = verified.ok && !verified.analysis.definitions.has(identifier);
  return verified.ok && gone
    ? succeed(analysis.source, verified.source, [])
    : fail(verified.ok ? 'unsafe-markup' : verified.reason);
}
