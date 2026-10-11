import type {
  FootnoteDefinition,
  FootnoteReference,
  Nodes,
  Root,
  Text
} from 'mdast';
import { ICharSpan, mapValue } from './charmap';
import { IRange } from './range';
import { isAtom, isContainer, nodeRange, walk } from './tree';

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
  const definitions = new Map<Nodes, string | null>();
  walk(root, (node, parent) => {
    const outer = (parent && definitions.get(parent)) ?? null;
    const definition =
      node.type === 'footnoteDefinition' ? node.identifier : outer;
    definitions.set(node, definition);
    if (isContainer(node)) {
      out.push({ node, definition });
      return false;
    }
    return undefined;
  });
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
