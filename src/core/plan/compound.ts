import type { IAnalysis } from '../model';
import { normalizeNote } from '../notes';
import { IRange, overlaps } from '../range';
import { tryAnalyze } from '../safe';
import { wholeRange } from './edits';
import { planHighlightDetailed } from './highlight';
import { planSetNote } from './note';
import { planRecolor } from './recolor';
import {
  fail,
  IChange,
  IPlanFailure,
  IPlanOptions,
  IPlanSuccess,
  PlanResult,
  succeed
} from './result';

interface IHighlighted {
  readonly highlighted: string;
  readonly start: number;
  readonly changes: readonly IChange[];
}

function chainNote(
  original: string,
  step: IHighlighted,
  markdown: string,
  options: IPlanOptions
): PlanResult {
  if (normalizeNote(markdown) === '') {
    return succeed(original, step.highlighted, step.changes);
  }
  const next = tryAnalyze(step.highlighted);
  if (next === null) {
    return fail('too-large');
  }
  const index = next.highlights.findIndex(h => h.open.start === step.start);
  const noted = planSetNote(next, index, markdown, options);
  if (!noted.ok) {
    return noted;
  }
  return succeed(original, noted.source, [...step.changes, ...noted.changes]);
}

/* Selecting a highlight that already has the chosen color changes nothing,
   but the note typed alongside it still has to be saved. */
function noteOnExisting(
  analysis: IAnalysis,
  selection: IRange,
  refusal: IPlanFailure,
  markdown: string,
  options: IPlanOptions
): PlanResult {
  const wanted = normalizeNote(markdown) !== '';
  const hit = analysis.highlights.filter(h =>
    overlaps(wholeRange(h), selection)
  );
  return refusal.reason === 'unchanged' && wanted && hit.length === 1
    ? planSetNote(analysis, hit[0].index, markdown, options)
    : refusal;
}

export function planHighlightWithNote(
  analysis: IAnalysis,
  selection: IRange,
  color: string,
  markdown: string,
  options: IPlanOptions
): PlanResult {
  const plan = planHighlightDetailed(analysis, selection, color, options);
  if (!plan.result.ok) {
    return noteOnExisting(analysis, selection, plan.result, markdown, options);
  }
  if (plan.created.length !== 1) {
    return fail('needs-single-block');
  }
  const { source, changes } = plan.result;
  const step = { highlighted: source, start: plan.created[0], changes };
  return chainNote(analysis.source, step, markdown, options);
}

function noteAfterRecolor(
  analysis: IAnalysis,
  recolored: IPlanSuccess,
  index: number,
  note: string,
  options: IPlanOptions
): PlanResult {
  const next = tryAnalyze(recolored.source);
  if (next === null) {
    return fail('too-large');
  }
  const noted = planSetNote(next, index, note, options);
  if (!noted.ok) {
    return noted.reason === 'unchanged' ? recolored : noted;
  }
  const changes = [...recolored.changes, ...noted.changes];
  return succeed(analysis.source, noted.source, changes);
}

export function planRecolorWithNote(
  analysis: IAnalysis,
  index: number,
  color: string,
  note: string,
  options: IPlanOptions
): PlanResult {
  const recolored = planRecolor(analysis, index, color, options);
  if (recolored.ok) {
    return noteAfterRecolor(analysis, recolored, index, note, options);
  }
  const onlyNote = recolored.reason === 'unchanged';
  return onlyNote ? planSetNote(analysis, index, note, options) : recolored;
}
