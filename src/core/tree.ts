import type { Nodes, Parents, Root } from 'mdast';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { gfm } from 'micromark-extension-gfm';
import { IRange } from './range';

const SYNTAX_EXTENSIONS = [gfm()];
const TREE_EXTENSIONS = [gfmFromMarkdown()];

const CONTAINER_TYPES = new Set(['paragraph', 'heading', 'tableCell']);
const PHRASING_PARENTS = new Set([
  'emphasis',
  'strong',
  'delete',
  'link',
  'linkReference'
]);
const ATOM_TYPES = new Set([
  'inlineCode',
  'html',
  'image',
  'imageReference',
  'footnoteReference',
  'break'
]);

export function parseMarkdown(source: string): Root {
  return fromMarkdown(source, {
    extensions: SYNTAX_EXTENSIONS,
    mdastExtensions: TREE_EXTENSIONS
  });
}

export function nodeRange(node: Nodes): IRange {
  const start = node.position?.start.offset ?? 0;
  const end = node.position?.end.offset ?? start;
  return { start, end };
}

export function isContainer(node: Nodes): boolean {
  return CONTAINER_TYPES.has(node.type);
}

export function isPhrasingParent(node: Nodes): node is Parents {
  return PHRASING_PARENTS.has(node.type);
}

export function isAtom(node: Nodes): boolean {
  return ATOM_TYPES.has(node.type);
}

export function childrenOf(node: Nodes): readonly Nodes[] {
  return 'children' in node ? (node.children as Nodes[]) : [];
}

/** Depth first, document order. Return false from `visit` to skip children. */
export function walk(
  node: Nodes,
  visit: (node: Nodes, parent: Nodes | null) => boolean | void,
  parent: Nodes | null = null
): void {
  if (visit(node, parent) === false) {
    return;
  }
  for (const child of childrenOf(node)) {
    walk(child, visit, node);
  }
}
