import { analyze } from './analyze';
import type { IAnalysis } from './model';

export const MAX_ANALYZE_LENGTH = 500_000;

/**
 * Analyze without risking the UI thread: sources above the size cap and
 * sources that overflow the stack yield null. Other errors are bugs and
 * propagate.
 */
export function tryAnalyze(source: string): IAnalysis | null {
  if (source.length > MAX_ANALYZE_LENGTH) {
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
