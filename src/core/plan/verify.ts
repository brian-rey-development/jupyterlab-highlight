import { applyEdits, coalesceEdits, IEdit } from '../diff';
import { delimiterRunSignature } from '../flanking';
import type { IAnalysis, IHighlight } from '../model';
import { tryAnalyze } from '../safe';
import { byStart } from '../range';
import { structureSignature } from '../signature';
import { editMapper, IEditMapper } from './mapping';
import { mathUnchanged } from './mathguard';
import type { FailureReason } from './result';

export { mapEnd, mapStart } from './mapping';

export interface IExpectedHighlight {
  readonly start: number;
  readonly end: number;
  readonly color: string | null;
  readonly note: string | null;
}

export interface IVerifiedEdit {
  readonly ok: true;
  readonly analysis: IAnalysis;
  readonly source: string;
}

export interface IVerifyFailure {
  readonly ok: false;
  readonly reason: Extract<FailureReason, 'unsafe-markup' | 'too-large'>;
}

export type Verification = IVerifiedEdit | IVerifyFailure;

const UNSAFE: IVerifyFailure = { ok: false, reason: 'unsafe-markup' };
const TOO_LARGE: IVerifyFailure = { ok: false, reason: 'too-large' };

function expectationOf(mapper: IEditMapper, h: IHighlight): IExpectedHighlight {
  return {
    start: mapper.start(h.open.start),
    end: mapper.end(h.close.end),
    color: h.color,
    note: h.note?.identifier ?? null
  };
}

function matches(h: IHighlight, expected: IExpectedHighlight): boolean {
  return (
    h.open.start === expected.start &&
    h.close.end === expected.end &&
    h.color === expected.color &&
    (h.note?.identifier ?? null) === expected.note
  );
}

function key(e: IExpectedHighlight): string {
  return `${e.start}:${e.end}:${e.color}:${e.note}`;
}

interface ISignature {
  readonly structure: string;
  readonly runs: string;
}

const signatures = new WeakMap<IAnalysis, ISignature>();

function signatureOf(analysis: IAnalysis): ISignature {
  const cached = signatures.get(analysis);
  if (cached) {
    return cached;
  }
  const fresh = {
    structure: structureSignature(analysis),
    runs: delimiterRunSignature(analysis)
  };
  signatures.set(analysis, fresh);
  return fresh;
}

function sameStructure(before: IAnalysis, after: IAnalysis): boolean {
  const a = signatureOf(before);
  const b = signatureOf(after);
  return a.structure === b.structure && a.runs === b.runs;
}

function expectedHighlights(
  before: IAnalysis,
  edits: readonly IEdit[],
  touched: ReadonlySet<number>,
  added: readonly IExpectedHighlight[]
): IExpectedHighlight[] {
  const mapper = editMapper(edits);
  const kept = before.highlights
    .filter(h => !touched.has(h.index))
    .map(h => expectationOf(mapper, h));
  return [...kept, ...added].sort(byStart);
}

function exactly(
  after: IAnalysis,
  expected: readonly IExpectedHighlight[]
): boolean {
  return (
    expected.length === after.highlights.length &&
    expected.every((e, i) => matches(after.highlights[i], e)) &&
    new Set(expected.map(key)).size === expected.length
  );
}

/**
 * Apply `edits` and accept the result only if the markdown structure is
 * unchanged once highlight syntax is ignored, the math is unchanged, and
 * the highlights are exactly the untouched ones plus `added`. Anything
 * else, such as a marker that would change how emphasis parses, makes the
 * edit unsafe. Results too large or too nested to analyze are refused.
 */
export function verifyEdit(
  before: IAnalysis,
  requested: readonly IEdit[],
  touched: ReadonlySet<number>,
  added: readonly IExpectedHighlight[],
  keepStructure = true
): Verification {
  const edits = coalesceEdits(requested);
  const source = applyEdits(before.source, edits);
  const after = tryAnalyze(source);
  if (after === null) {
    return TOO_LARGE;
  }
  const expected = expectedHighlights(before, edits, touched, added);
  const safe =
    (!keepStructure || sameStructure(before, after)) &&
    mathUnchanged(before, after, edits) &&
    exactly(after, expected);
  return safe ? { ok: true, analysis: after, source } : UNSAFE;
}
