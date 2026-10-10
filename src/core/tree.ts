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
  return 'children' in node ? node.children : [];
}

/** Depth first, document order. Return false from `visit` to skip children. */
export function walk(
  root: Nodes,
  visit: (node: Nodes, parent: Nodes | null) => boolean | void
): void {
  const stack: Array<{ node: Nodes; parent: Nodes | null }> = [
    { node: root, parent: null }
  ];
  for (let item = stack.pop(); item; item = stack.pop()) {
    if (visit(item.node, item.parent) === false) {
      continue;
    }
    const children = childrenOf(item.node);
    for (let i = children.length - 1; i >= 0; i -= 1) {
      stack.push({ node: children[i], parent: item.node });
    }
  }
}
