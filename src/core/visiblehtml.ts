import type { Html, Nodes } from 'mdast';
import { ICharSpan, mapLiteral, referenceAt } from './charmap';
import { htmlTextIndices } from './htmltext';
import type { VisibleToken } from './model';
import { nodeRange } from './tree';

const HIDDEN_OPEN =
  /^<(script|style)(?=[\s/>])[^>]*[^/>]>$|^<(script|style)>$/i;
const HIDDEN_CLOSE = /^<\/(script|style)\s*>$/i;

type Foreign = Extract<VisibleToken, { kind: 'foreign' }>;

function foreign(char: string, start: number, end: number): Foreign {
  return { kind: 'foreign', char, start, end, container: null };
}

function referenceTokens(
  spans: readonly ICharSpan[],
  at: number,
  reference: { readonly text: string; readonly end: number }
): Foreign[] {
  const start = spans[at].start;
  const end = spans[reference.end - 1].end;
  return reference.text.split('').map(char => foreign(char, start, end));
}

/**
 * Text a reader sees in a raw HTML node, as inert tokens: rendered, but
 * never selectable. Empty when the node cannot be located in the source.
 */
export function htmlTokens(source: string, node: Html): Foreign[] {
  const spans = mapLiteral(source, nodeRange(node), node.value);
  const indices = spans === null ? [] : htmlTextIndices(node.value);
  const out: Foreign[] = [];
  for (let i = 0; spans !== null && i < indices.length; i += 1) {
    const at = indices[i];
    const reference =
      node.value[at] === '&' ? referenceAt(node.value, at) : null;
    if (reference === null) {
      out.push(foreign(node.value[at], spans[at].start, spans[at].end));
    } else {
      out.push(...referenceTokens(spans, at, reference));
      i += reference.end - at - 1;
    }
  }
  return out;
}

/** Children without the inline content of script and style elements. */
export function shownChildren(children: readonly Nodes[]): Nodes[] {
  const shown: Nodes[] = [];
  let hiddenUntil: string | null = null;
  for (const child of children) {
    const value = child.type === 'html' ? child.value : '';
    const open = HIDDEN_OPEN.exec(value);
    const close = HIDDEN_CLOSE.exec(value);
    if (hiddenUntil === null && open) {
      hiddenUntil = (open[1] ?? open[2]).toLowerCase();
    } else if (
      hiddenUntil !== null &&
      close?.[1].toLowerCase() === hiddenUntil
    ) {
      hiddenUntil = null;
    } else if (hiddenUntil === null) {
      shown.push(child);
    }
  }
  return shown;
}
