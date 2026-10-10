import { analyze, IAnalysis, tryAnalyze } from '../core';

const EMPTY_ANALYSIS = analyze('');

/** Analysis of `source`, or an empty one when it is too large to parse. */
export function analysisOrEmpty(source: string): IAnalysis {
  return tryAnalyze(source) ?? EMPTY_ANALYSIS;
}
