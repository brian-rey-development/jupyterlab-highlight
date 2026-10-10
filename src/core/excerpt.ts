import type { Text } from 'mdast';
import { appendAll } from './list';
import type { IAnalysis, IContainer } from './model';
import type { IRange } from './range';
import { nodeRange, walk } from './tree';

const NEWLINE = '\n';

function textStarts(analysis: IAnalysis, node: Text): number[] {
  const spans = analysis.spans.get(node) ?? [];
  return spans
    .filter((_, i) => i === 0 || node.value[i - 1] === NEWLINE)
    .map(span => span.start);
}

const startsByContainer = new WeakMap<IContainer, number[]>();

/**
 * Source offsets where inline content can begin: the start of every inline
 * node and of every text run. The first one on a line sits right after the
 * line's block prefix, such as `> ` or list indentation.
 */
function contentStarts(analysis: IAnalysis, container: IContainer): number[] {
  const cached = startsByContainer.get(container);
  if (cached) {
    return cached;
  }
  const starts: number[] = [];
  walk(container.node, node => {
    if (node.type === 'text') {
      appendAll(starts, textStarts(analysis, node));
    } else {
      starts.push(nodeRange(node).start);
    }
  });
  starts.sort((a, b) => a - b);
  startsByContainer.set(container, starts);
  return starts;
}

function firstAtLeast(sorted: readonly number[], at: number): number | null {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (sorted[mid] < at) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  return low < sorted.length ? sorted[low] : null;
}

/** Where the content of the line after `eol` begins, or just after `eol`. */
function lineContentStart(
  source: string,
  starts: readonly number[],
  eol: number
): number {
  const next = firstAtLeast(starts, eol + 1);
  const lineEnd = source.indexOf(NEWLINE, eol + 1);
  const inLine = next !== null && (lineEnd < 0 || next <= lineEnd);
  return inLine ? next : eol + 1;
}

function withoutPrefixes(
  source: string,
  content: IRange,
  starts: readonly number[]
): string {
  const parts: string[] = [];
  let from = content.start;
  let eol = source.indexOf(NEWLINE, from);
  while (eol >= 0 && eol < content.end) {
    parts.push(source.slice(from, eol + 1));
    from = Math.min(lineContentStart(source, starts, eol), content.end);
    eol = source.indexOf(NEWLINE, eol + 1);
  }
  parts.push(source.slice(from, content.end));
  return parts.join('');
}

/**
 * Markdown of the content of highlight `index` with the block prefixes of
 * continuation lines (`> `, list indentation) removed, so it reads the
 * same as it would outside a quote or list. Empty for an unknown index.
 */
export function highlightMarkdown(analysis: IAnalysis, index: number): string {
  const h = analysis.highlights[index];
  const container = h && analysis.containers[h.container];
  if (!h || !container) {
    return '';
  }
  return withoutPrefixes(
    analysis.source,
    h.content,
    contentStarts(analysis, container)
  );
}
