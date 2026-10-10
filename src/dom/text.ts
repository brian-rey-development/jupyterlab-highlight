import type { RenderedChar } from '../core/align';
import { appendAll } from '../core/list';

/** Rendered as something other than text, so treated as one opaque unit. */
const OPAQUE_SELECTOR = [
  'mjx-container',
  '.MathJax',
  '.MathJax_Display',
  '.MathJax_Preview',
  '.katex',
  '.jp-RenderedMermaid',
  'svg',
  'img',
  'input'
].join(', ');

/** Added by JupyterLab or the browser, never part of the source text. */
const SKIPPED_SELECTOR = '.jp-InternalAnchorLink, script, style, template';

interface IPoint {
  readonly node: Node;
  readonly offset: number;
}

export interface IRenderedToken {
  readonly char: RenderedChar;
  readonly start: IPoint;
  readonly end: IPoint;
}

function elementPoints(
  parent: Node,
  element: Element
): Pick<IRenderedToken, 'start' | 'end'> {
  const index = Array.prototype.indexOf.call(parent.childNodes, element);
  return {
    start: { node: parent, offset: index },
    end: { node: parent, offset: index + 1 }
  };
}

function textTokens(node: Text): IRenderedToken[] {
  return Array.from({ length: node.data.length }, (_, index) => ({
    char: node.data[index],
    start: { node, offset: index },
    end: { node, offset: index + 1 }
  }));
}

function isText(node: Node): node is Text {
  return node.nodeType === Node.TEXT_NODE;
}

function isElement(node: Node): node is Element {
  return node.nodeType === Node.ELEMENT_NODE;
}

function collect(node: Node, parent: Node, out: IRenderedToken[]): void {
  if (isText(node)) {
    appendAll(out, textTokens(node));
    return;
  }
  if (!isElement(node)) {
    return;
  }
  if (node.matches(SKIPPED_SELECTOR)) {
    return;
  }
  if (node.matches(OPAQUE_SELECTOR)) {
    out.push({ char: null, ...elementPoints(parent, node) });
    return;
  }
  node.childNodes.forEach(child => collect(child, node, out));
}

/**
 * Characters a reader sees in a rendered markdown host, in document order,
 * one token per UTF-16 unit, with typeset math and diagrams as opaque
 * tokens. Only the host subtree is read.
 */
export function renderedTokens(host: Element): IRenderedToken[] {
  const out: IRenderedToken[] = [];
  host.childNodes.forEach(child => collect(child, host, out));
  return out;
}

function lowerBound(
  count: number,
  isAfter: (index: number) => boolean
): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (isAfter(middle)) {
      high = middle;
    } else {
      low = middle + 1;
    }
  }
  return low;
}

/**
 * Inclusive token indices fully covered by `range`, or null when no
 * token is. Tokens are in document order, so both ends are found by
 * binary search with `Range.comparePoint`.
 */
export function selectedTokenRange(
  tokens: readonly IRenderedToken[],
  range: Range
): { first: number; last: number } | null {
  const compare = (p: IPoint) => range.comparePoint(p.node, p.offset);
  const first = lowerBound(tokens.length, i => compare(tokens[i].start) >= 0);
  const last = lowerBound(tokens.length, i => compare(tokens[i].end) > 0) - 1;
  return first <= last ? { first, last } : null;
}

export function tokenChars(tokens: readonly IRenderedToken[]): RenderedChar[] {
  return tokens.map(t => t.char);
}
