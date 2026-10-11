import { analyze } from './analyze';
import { isTooCostly } from './cost';
import type { IAnalysis } from './model';

export const MAX_ANALYZE_LENGTH = 50_000;

/**
 * Analyze without risking the UI thread: sources above the size cap or the
 * cost model (see `cost.ts`), and sources that overflow the stack, yield
 * null, and so does any other failure.
 */
export function tryAnalyze(source: string): IAnalysis | null {
  if (source.length > MAX_ANALYZE_LENGTH || isTooCostly(source)) {
    return null;
  }
  try {
    return analyze(source);
  } catch {
    // Analysis consumers run inside menu and command enablement, which cannot catch.
    return null;
  }
}
