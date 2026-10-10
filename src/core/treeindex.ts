import type {
  FootnoteDefinition,
  FootnoteReference,
  Nodes,
  Root,
  Text
} from 'mdast';
import { ICharSpan, mapValue } from './charmap';
import { IRange } from './range';
import { childrenOf, isAtom, isContainer, nodeRange, walk } from './tree';

const CODE_TYPES = new Set(['code', 'inlineCode', 'html']);

export interface ITreeIndex {
  readonly spans: Map<Text, readonly ICharSpan[]>;
  readonly code: IRange[];
  readonly atoms: IRange[];
  readonly refs: FootnoteReference[];
  readonly definitions: FootnoteDefinition[];
  readonly containers: Array<{ node: Nodes; definition: string | null }>;
}

function collectContainers(root: Nodes): ITreeIndex['containers'] {
  const out: ITreeIndex['containers'] = [];
  const stack: Array<{ node: Nodes; definition: string | null }> = [
    { node: root, definition: null }
  ];
  for (let item = stack.pop(); item; item = stack.pop()) {
    const { node, definition } = item;
    if (isContainer(node)) {
      out.push({ node, definition });
      continue;
    }
    const inner =
      node.type === 'footnoteDefinition' ? node.identifier : definition;
    const children = childrenOf(node);
    for (let i = children.length - 1; i >= 0; i -= 1) {
      stack.push({ node: children[i], definition: inner });
    }
  }
  return out;
}

function indexNode(source: string, node: Nodes, index: ITreeIndex): void {
  const span = nodeRange(node);
  if (node.type === 'text') {
    index.spans.set(node, mapValue(source, span, node.value) ?? []);
  } else if (node.type === 'footnoteReference') {
    index.refs.push(node);
  } else if (node.type === 'footnoteDefinition') {
    index.definitions.push(node);
  }
  if (CODE_TYPES.has(node.type)) {
    index.code.push(span);
  }
  if (isAtom(node)) {
    index.atoms.push(span);
  }
}

export function indexTree(source: string, tree: Root): ITreeIndex {
  const index: ITreeIndex = {
    spans: new Map(),
    code: [],
    atoms: [],
    refs: [],
    definitions: [],
    containers: collectContainers(tree)
  };
  walk(tree, node => indexNode(source, node, index));
  return index;
}
