import type { IAnalysis, IHighlight } from '../model';
import { isColorName, MARKER, openMarker } from '../syntax';
import {
  fail,
  FailureReason,
  IChange,
  IPlanOptions,
  PlanResult,
  succeed
} from './result';
import { IExpectedHighlight, verifyEdit } from './verify';

function recolorEdit(
  analysis: IAnalysis,
  h: IHighlight,
  color: string,
  options: IPlanOptions
) {
  const content = analysis.source.slice(h.content.start, h.content.end);
  const open = openMarker(color, options.defaultColor, content);
  const delta = open.length - (h.open.end - h.open.start);
  const expected: IExpectedHighlight = {
    start: h.open.start,
    end: h.close.end + delta,
    color: open === MARKER ? null : color,
    note: h.note?.identifier ?? null
  };
  return { edit: { ...h.open, text: open }, expected };
}

function recolorChange(
  h: IHighlight,
  color: string | null,
  note: string | null
): IChange {
  return { kind: 'recolored', text: h.text, color, note };
}

function refusalFor(
  h: IHighlight | undefined,
  color: string,
  options: IPlanOptions
): FailureReason | null {
  if (!h) {
    return 'unknown-highlight';
  }
  if (!isColorName(color)) {
    return 'invalid-color';
  }
  return color === (h.color ?? options.defaultColor) ? 'unchanged' : null;
}

export function planRecolor(
  analysis: IAnalysis,
  index: number,
  color: string,
  options: IPlanOptions
): PlanResult {
  const h = analysis.highlights[index];
  const refusal = refusalFor(h, color, options);
  if (refusal) {
    return fail(refusal);
  }
  const { edit, expected } = recolorEdit(analysis, h, color, options);
  const verified = verifyEdit(analysis, [edit], new Set([index]), [expected]);
  if (!verified.ok) {
    return fail(verified.reason);
  }
  const change = recolorChange(h, expected.color, expected.note);
  return succeed(analysis.source, verified.source, [change]);
}
