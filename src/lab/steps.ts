import {
  IAnalysis,
  IEdit,
  IPlanOptions,
  planHighlight,
  planRecolor,
  planRemove,
  planRemoveAt,
  PlanResult
} from '../core';
import type { ISegment } from './segments';
import type { IMarkdownSource } from './sources';

export interface IStep {
  readonly segment: ISegment;
  readonly plan: (analysis: IAnalysis, options: IPlanOptions) => PlanResult;
  /**
   * The plan removes text on purpose, so its render cannot match the
   * original. The core has already compared its structure.
   */
  readonly removesText?: boolean;
}

export interface IPlanned {
  readonly segment: ISegment;
  readonly result: Extract<PlanResult, { ok: true }>;
  /** Analysis of `result.source`, already computed while verifying it. */
  readonly after: IAnalysis;
}

export function shifted(edits: readonly IEdit[], offset: number): IEdit[] {
  return edits.map(e => ({
    start: e.start + offset,
    end: e.end + offset,
    text: e.text
  }));
}

export function isStale(source: IMarkdownSource, text: string): boolean {
  return !source.isAlive() || source.text() !== text;
}

export function isCurrent(segment: ISegment): boolean {
  return !isStale(segment.source, segment.text);
}

export function removeStep(segment: ISegment): IStep {
  return {
    segment,
    plan: a =>
      segment.range
        ? planRemove(a, segment.range)
        : planRemoveAt(a, segment.touched[0])
  };
}

export function highlightStep(segment: ISegment, color: string): IStep {
  return {
    segment,
    plan: (a, o) =>
      segment.range
        ? planHighlight(a, segment.range, color, o)
        : planRecolor(a, segment.touched[0], color, o)
  };
}

export function hasNoteLink(analysis: IAnalysis, index: number): boolean {
  return (analysis.highlights[index]?.note ?? null) !== null;
}
