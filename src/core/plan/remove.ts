import { applyEdits, IEdit } from '../diff';
import type { IAnalysis, IHighlight } from '../model';
import { byStart, IRange, overlaps } from '../range';
import { definitionRanges } from '../noteindex';
import { tryAnalyze } from '../safe';
import { structureSignature } from '../signature';
import { definitionRemovals, releasedDefinitionEdits } from './definitions';
import { removalChange, syntaxEdits, wholeRange } from './edits';
import { fail, PlanResult, succeed } from './result';
import { verifyEdit } from './verify';

function removalEditsWithDefinitions(
  analysis: IAnalysis,
  targets: readonly IHighlight[]
): IEdit[] {
  const notes = targets.flatMap(h => (h.note ? [h.note] : []));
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
  const edits = removalEditsWithDefinitions(analysis, targets);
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

function withoutDefinitions(
  analysis: IAnalysis,
  ranges: readonly IRange[]
): IAnalysis | null {
  const source = applyEdits(
    analysis.source,
    ranges.map(range => ({ ...range, text: '' }))
  );
  return tryAnalyze(source);
}

/*
 * Deleting an orphan changes what renders, since it shows as text, but it
 * must change nothing else: what is left has to be the document with just
 * that block gone, not neighbours that merged when the gap closed.
 */
function leavesRest(
  analysis: IAnalysis,
  ranges: readonly IRange[],
  after: IAnalysis
): boolean {
  const expected = withoutDefinitions(analysis, ranges);
  return (
    expected !== null &&
    structureSignature(expected) === structureSignature(after)
  );
}

export function planDeleteDefinition(
  analysis: IAnalysis,
  identifier: string
): PlanResult {
  const known = analysis.definitions.has(identifier);
  if (!known || (analysis.referenceCounts.get(identifier) ?? 0) > 0) {
    return fail('no-note');
  }
  const ranges = definitionRanges(analysis, new Set([identifier]));
  const edits = definitionRemovals(analysis.source, ranges);
  const verified = verifyEdit(analysis, edits, new Set(), [], false);
  if (!verified.ok) {
    return fail(verified.reason);
  }
  const gone = !verified.analysis.definitions.has(identifier);
  return gone && leavesRest(analysis, ranges, verified.analysis)
    ? succeed(analysis.source, verified.source, [])
    : fail('unsafe-markup');
}
