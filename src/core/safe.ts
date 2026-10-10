import { analyze } from './analyze';
import type { IAnalysis } from './model';

/*
 * micromark resolves links, emphasis, footnotes and nested containers in
 * superlinear time, and hostile input such as `*a** ` repeated costs 3 s at
 * 50k characters and 13 s at 100k. Capping the size, the delimiters per
 * paragraph and the container nesting per line keeps the worst case
 * measured at under 0.7 s while real notes stay far below. Brackets are
 * measured apart from emphasis because they are far cheaper, which keeps
 * documents with thousands of footnote definitions or code in range.
 */
export const MAX_ANALYZE_LENGTH = 50_000;
const MAX_EMPHASIS_DELIMITERS = 5_000;
const MAX_BRACKET_DELIMITERS = 15_000;
export const MAX_CONTAINER_DEPTH = 100;

const LINE_BREAK = /\r\n|\r|\n/;
const BLANK_LINE = /^[ \t]*$/;
const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const CONTAINER_MARKER = /[ \t]*(?:>|[-+*](?=[ \t])|\d{1,9}[.)](?=[ \t]))/y;
const EMPHASIS = new Set(['*', '_', '~']);
const BRACKETS = new Set(['[', ']', '\\']);

interface IDensity {
  emphasis: number;
  brackets: number;
  fence: string | null;
}

function containerDepth(line: string): number {
  CONTAINER_MARKER.lastIndex = 0;
  let depth = 0;
  while (depth <= MAX_CONTAINER_DEPTH && CONTAINER_MARKER.test(line)) {
    depth += 1;
  }
  return depth;
}

function fenceAfter(line: string, fence: string | null): string | null {
  const match = FENCE_LINE.exec(line);
  if (match === null) {
    return fence;
  }
  if (fence === null) {
    return match[2].includes('`') && match[1][0] === '`' ? null : match[1];
  }
  const closes =
    match[1][0] === fence[0] &&
    match[1].length >= fence.length &&
    BLANK_LINE.test(match[2]);
  return closes ? null : fence;
}

function countDelimiters(line: string, density: IDensity): void {
  for (const char of line) {
    if (EMPHASIS.has(char)) {
      density.emphasis += 1;
    } else if (BRACKETS.has(char)) {
      density.brackets += 1;
    }
  }
}

function overBudget(density: IDensity): boolean {
  return (
    density.emphasis > MAX_EMPHASIS_DELIMITERS ||
    density.brackets > MAX_BRACKET_DELIMITERS
  );
}

/** True when `line` is plain text for density purposes (not inside code). */
function isMeasured(line: string, density: IDensity): boolean {
  const before = density.fence;
  density.fence = fenceAfter(line, before);
  return before === null && density.fence === null;
}

function isTooDense(source: string): boolean {
  const density: IDensity = { emphasis: 0, brackets: 0, fence: null };
  for (const line of source.split(LINE_BREAK)) {
    if (containerDepth(line) > MAX_CONTAINER_DEPTH) {
      return true;
    }
    if (BLANK_LINE.test(line)) {
      Object.assign(density, { emphasis: 0, brackets: 0 });
    } else if (isMeasured(line, density)) {
      countDelimiters(line, density);
    }
    if (overBudget(density)) {
      return true;
    }
  }
  return false;
}

/**
 * Analyze without risking the UI thread: sources above the size cap, with
 * too many delimiters in one paragraph, nested too deep, or that overflow
 * the stack yield null. Other errors are bugs and propagate.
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
