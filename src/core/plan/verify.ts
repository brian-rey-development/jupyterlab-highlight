import { analyze } from '../analyze';
import { applyEdits, IEdit } from '../diff';
import type { IAnalysis, IHighlight } from '../model';
import { delimiterRunSignature } from '../flanking';
import { structureSignature } from '../signature';

export interface IExpectedHighlight {
  readonly start: number;
  readonly end: number;
  readonly color: string | null;
  readonly note: string | null;
}

export interface IVerifiedEdit {
  readonly analysis: IAnalysis;
  readonly source: string;
}

function shiftBy(
  edits: readonly IEdit[],
  include: (edit: IEdit) => boolean
): number {
  return edits
    .filter(include)
    .reduce((sum, e) => sum + e.text.length - (e.end - e.start), 0);
}

/** Map an offset through edits; insertions at the offset push starts right. */
export function mapStart(edits: readonly IEdit[], offset: number): number {
  return offset + shiftBy(edits, e => e.end <= offset);
}

/** Map an offset through edits; insertions at the offset leave ends alone. */
export function mapEnd(edits: readonly IEdit[], offset: number): number {
  return (
    offset +
    shiftBy(
      edits,
      e => e.end < offset || (e.end === offset && e.start < offset)
    )
  );
}

function expectationOf(
  edits: readonly IEdit[],
  h: IHighlight
): IExpectedHighlight {
  return {
    start: mapStart(edits, h.open.start),
    end: mapEnd(edits, h.close.end),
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

function sameStructure(before: IAnalysis, after: IAnalysis): boolean {
  return (
    structureSignature(after) === structureSignature(before) &&
    delimiterRunSignature(after) === delimiterRunSignature(before)
  );
}

function expectedHighlights(
  before: IAnalysis,
  edits: readonly IEdit[],
  touched: ReadonlySet<number>,
  added: readonly IExpectedHighlight[]
): IExpectedHighlight[] {
  const kept = before.highlights
    .filter(h => !touched.has(h.index))
    .map(h => expectationOf(edits, h));
  return [...kept, ...added].sort((a, b) => a.start - b.start);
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
 * unchanged once highlight syntax is ignored, and the highlights are
 * exactly the untouched ones plus `added`. Anything else, such as a marker
 * that would change how emphasis parses, makes the edit unsafe.
 */
export function verifyEdit(
  before: IAnalysis,
  edits: readonly IEdit[],
  touched: ReadonlySet<number>,
  added: readonly IExpectedHighlight[],
  keepStructure = true
): IVerifiedEdit | null {
  const source = applyEdits(before.source, edits);
  const after = analyze(source);
  if (keepStructure && !sameStructure(before, after)) {
    return null;
  }
  const expected = expectedHighlights(before, edits, touched, added);
  return exactly(after, expected) ? { analysis: after, source } : null;
}
