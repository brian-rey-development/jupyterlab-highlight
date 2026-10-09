import type { IAnalysis } from './model';
import { nodeRange } from './tree';

function renderedBlocks(analysis: IAnalysis): string[] {
  return analysis.tree.children
    .filter(node => node.type !== 'footnoteDefinition')
    .map(node => {
      const span = nodeRange(node);
      return analysis.source.slice(span.start, span.end);
    });
}

/**
 * Top level blocks whose markdown differs between two versions of a
 * document, as (before, after) pairs. Footnote definitions are skipped
 * because notes are never rendered inline. Returns null when the block
 * lists do not line up, which callers must treat as a structural change.
 */
export function changedBlocks(
  before: IAnalysis,
  after: IAnalysis
): Array<[string, string]> | null {
  const a = renderedBlocks(before);
  const b = renderedBlocks(after);
  if (a.length !== b.length) {
    return null;
  }
  return a.flatMap((block, i): Array<[string, string]> =>
    block === b[i] ? [] : [[block, b[i]]]
  );
}
