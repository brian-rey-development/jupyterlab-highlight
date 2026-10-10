import type { IAnalysis, IHighlight } from '../model';
import { isColorName, MARKER, openMarker } from '../syntax';
import { fail, IChange, IPlanOptions, PlanResult, succeed } from './result';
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
  color: string,
  note: string | null
): IChange {
  return { kind: 'recolored', text: h.text, color, note };
}

/** Change the color of one highlight, leaving its content untouched. */
export function planRecolor(
  analysis: IAnalysis,
  index: number,
  color: string,
  options: IPlanOptions
): PlanResult {
  const h = analysis.highlights[index];
  if (!h || !isColorName(color)) {
    return fail(h ? 'invalid-color' : 'unknown-highlight');
  }
  const { edit, expected } = recolorEdit(analysis, h, color, options);
  const verified = verifyEdit(analysis, [edit], new Set([index]), [expected]);
  if (!verified) {
    return fail('unsafe-markup');
  }
  const change = recolorChange(h, color, expected.note);
  return succeed(analysis.source, verified.source, [change]);
}
