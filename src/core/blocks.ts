import type { IAnalysis } from './model';
import { renderView } from './renderview';
import { nodeRange } from './tree';

const LINE_BREAK = '\n';
const DEFINITION_TYPES = new Set(['definition', 'footnoteDefinition']);

/**
 * Block `index` of the rendered view, from the start of its line so the
 * indentation it was written with is kept, or null when out of range.
 */
export function blockContext(
  analysis: IAnalysis,
  index: number
): string | null {
  const view = renderView(analysis);
  const node = view?.tree.children[index];
  if (!view || !node) {
    return null;
  }
  const span = nodeRange(node);
  const from = view.source.lastIndexOf(LINE_BREAK, span.start - 1) + 1;
  return view.source.slice(from, span.end);
}

function renderedBlocks(analysis: IAnalysis): string[] | null {
  const view = renderView(analysis);
  if (!view) {
    return null;
  }
  return view.tree.children.map((_, i) => blockContext(analysis, i) ?? '');
}

/**
 * Source of every link and footnote definition that stays in the
 * document when it renders. They render as nothing, but they decide how
 * the blocks around them resolve links, so a block rendered alone needs
 * them in front of it. Orphans are blocks of their own, not listed here.
 */
export function definitionSources(analysis: IAnalysis): string[] {
  const view = renderView(analysis);
  return (view?.tree.children ?? [])
    .filter(node => DEFINITION_TYPES.has(node.type))
    .map(node => {
      const span = nodeRange(node);
      return (view?.source ?? '').slice(span.start, span.end);
    });
}

/**
 * Top level blocks of the rendered view whose markdown differs between two
 * versions of a document, as (before, after) pairs, each with the
 * indentation of its first line. Attached notes are not part of the view
 * because they are never rendered inline, while orphaned definitions are
 * blocks like any other, since they render as the text they are. Returns
 * null when the block lists do not line up, which callers must treat as a
 * structural change.
 */
export function changedBlocks(
  before: IAnalysis,
  after: IAnalysis
): Array<[string, string]> | null {
  const a = renderedBlocks(before);
  const b = renderedBlocks(after);
  if (a === null || b === null || a.length !== b.length) {
    return null;
  }
  return a.flatMap((block, i): Array<[string, string]> =>
    block === b[i] ? [] : [[block, b[i]]]
  );
}
