import { analyze } from './analyze';
import type { IAnalysis } from './model';

/*
 * micromark resolves links, emphasis and footnotes in superlinear time, and
 * hostile input such as `*a** ` repeated costs 3 s at 50k characters and
 * 13 s at 100k. Capping the size and the delimiters per paragraph keeps
 * the worst case measured at under 0.7 s while real notes stay far below.
 */
export const MAX_ANALYZE_LENGTH = 50_000;
const MAX_PARAGRAPH_DELIMITERS = 5_000;
const PARAGRAPH_BREAK = /(?:\r\n|\r|\n)[ \t]*(?:\r\n|\r|\n)/;
const DELIMITER = /[*_~[\]\\]/g;

function isTooDense(source: string): boolean {
  return source
    .split(PARAGRAPH_BREAK)
    .some(
      paragraph =>
        (paragraph.match(DELIMITER)?.length ?? 0) > MAX_PARAGRAPH_DELIMITERS
    );
}

/**
 * Analyze without risking the UI thread: sources above the size cap, with
 * too many delimiters in one paragraph, or that overflow the stack yield
 * null. Other errors are bugs and propagate.
 */
export function tryAnalyze(source: string): IAnalysis | null {
  if (source.length > MAX_ANALYZE_LENGTH || isTooDense(source)) {
    return null;
  }
  try {
    return analyze(source);
  } catch (error) {
    if (error instanceof RangeError) {
      return null;
    }
    throw error;
  }
}
