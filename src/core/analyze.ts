import type {
  FootnoteDefinition,
  FootnoteReference,
  Nodes,
  Root,
  Text
} from 'mdast';
import { ICharSpan, mapValue } from './charmap';
import { MASK_OFF, MASK_ON } from './mask';
import { findMathRanges } from './math';
import type {
  IAnalysis,
  IContainer,
  IHighlight,
  INoteDefinition,
  IVisibleToken
} from './model';
import { parseDefinitionBody } from './notes';
import { IRange } from './range';
import { IHighlightDraft, IScanContext, scanPhrasing } from './scan';
import {
  childrenOf,
  isAtom,
  isContainer,
  nodeRange,
  parseMarkdown,
  walk
} from './tree';
import { visibleText, visibleTokens } from './visible';

const CODE_TYPES = new Set(['code', 'inlineCode', 'html']);

interface ITreeIndex {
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

function indexTree(source: string, tree: Root): ITreeIndex {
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

function fillRange(
  mask: Uint8Array | Int32Array,
  span: IRange,
  value: number
): void {
  mask.fill(value, span.start, Math.min(span.end, mask.length));
}

function literalMask(
  source: string,
  spans: ITreeIndex['spans'],
  math: readonly IRange[]
): Uint8Array {
  const mask = new Uint8Array(source.length);
  spans.forEach(list => {
    list
      .filter(span => span.literal)
      .forEach(span => fillRange(mask, span, MASK_ON));
  });
  math.forEach(span => fillRange(mask, span, MASK_OFF));
  return mask;
}

function mathMask(length: number, math: readonly IRange[]): Int32Array {
  const mask = new Int32Array(length);
  math.forEach((span, index) => fillRange(mask, span, index + 1));
  return mask;
}

function scanContext(
  source: string,
  index: ITreeIndex,
  math: IRange[]
): IScanContext {
  return {
    source,
    literal: literalMask(source, index.spans, math),
    spans: index.spans,
    refsByStart: new Map(index.refs.map(ref => [nodeRange(ref).start, ref])),
    definitions: new Set(index.definitions.map(def => def.identifier))
  };
}

/* Footnote definitions are notes, not document text. marked has no
   footnote support, so highlights inside them would render inconsistently. */
function findDrafts(ctx: IScanContext, index: ITreeIndex) {
  return index.containers
    .filter(c => c.definition === null)
    .flatMap(({ node }) =>
      scanPhrasing(ctx, node).map(draft => ({ draft, node }))
    )
    .sort((a, b) => a.draft.open.start - b.draft.open.start);
}

function hiddenMask(
  length: number,
  drafts: readonly IHighlightDraft[],
  definitions: readonly FootnoteDefinition[]
): Uint8Array {
  const mask = new Uint8Array(length);
  const attached = new Set(drafts.map(d => d.note?.identifier));
  drafts.forEach(draft => {
    [draft.open, draft.close, draft.note?.ref]
      .filter((span): span is IRange => span !== undefined)
      .forEach(span => fillRange(mask, span, MASK_ON));
  });
  definitions
    .filter(def => attached.has(def.identifier))
    .forEach(def => fillRange(mask, nodeRange(def), MASK_ON));
  return mask;
}

function noteDefinitions(
  source: string,
  nodes: readonly FootnoteDefinition[]
): Map<string, INoteDefinition> {
  const out = new Map<string, INoteDefinition>();
  for (const node of nodes) {
    const span = nodeRange(node);
    if (!out.has(node.identifier)) {
      out.set(node.identifier, {
        label: node.label ?? node.identifier,
        identifier: node.identifier,
        range: span,
        markdown: parseDefinitionBody(source.slice(span.start, span.end))
      });
    }
  }
  return out;
}

function countReferences(
  refs: readonly FootnoteReference[],
  drafts: readonly IHighlightDraft[]
): Map<string, number> {
  const counts = new Map<string, number>();
  const bump = (id: string) => counts.set(id, (counts.get(id) ?? 0) + 1);
  refs.forEach(ref => bump(ref.identifier));
  const nodeStarts = new Set(refs.map(ref => nodeRange(ref).start));
  for (const { note } of drafts) {
    if (note && !nodeStarts.has(note.ref.start)) {
      bump(note.identifier);
    }
  }
  return counts;
}

interface IFound {
  readonly draft: IHighlightDraft;
  readonly node: Nodes;
}

interface ILocated {
  readonly tree: Root;
  readonly index: ITreeIndex;
  readonly math: IRange[];
  readonly found: IFound[];
  readonly containerIds: Map<Nodes, number>;
  readonly hidden: Uint8Array;
}

function locate(source: string): ILocated {
  const tree = parseMarkdown(source);
  const index = indexTree(source, tree);
  const math = findMathRanges(source);
  const found = findDrafts(scanContext(source, index, math), index);
  const containerIds = new Map(index.containers.map((c, i) => [c.node, i]));
  const drafts = found.map(f => f.draft);
  const hidden = hiddenMask(source.length, drafts, index.definitions);
  return { tree, index, math, found, containerIds, hidden };
}

function visibleOf(source: string, located: ILocated): IVisibleToken[] {
  const { index, math, hidden, containerIds, tree } = located;
  const mathAt = mathMask(source.length, math);
  const ctx = {
    source,
    spans: index.spans,
    hidden,
    mathAt,
    math,
    containers: containerIds
  };
  return visibleTokens(ctx, tree);
}

function toHighlights(
  located: ILocated,
  visible: readonly IVisibleToken[]
): IHighlight[] {
  return located.found.map(({ draft, node }, i) => {
    const content = { start: draft.open.end, end: draft.close.start };
    const container = located.containerIds.get(node) ?? -1;
    return {
      ...draft,
      index: i,
      content,
      container,
      text: visibleText(visible, content)
    };
  });
}

function toContainers(index: ITreeIndex): IContainer[] {
  return index.containers.map((c, i) => ({
    index: i,
    range: nodeRange(c.node),
    node: c.node,
    definition: c.definition
  }));
}

function analyzeNotes(source: string, located: ILocated) {
  const { index } = located;
  const definitions = noteDefinitions(source, index.definitions);
  const drafts = located.found.map(f => f.draft);
  const referenceCounts = countReferences(index.refs, drafts);
  const orphans = [...definitions.values()].filter(
    d => !referenceCounts.get(d.identifier)
  );
  return { definitions, orphans, referenceCounts };
}

/**
 * Parse `source` and locate every highlight, note and visible character.
 * Pure and deterministic, the same source always yields the same result.
 */
export function analyze(source: string): IAnalysis {
  const located = locate(source);
  const { tree, index, math, hidden } = located;
  const visible = visibleOf(source, located);
  const notes = analyzeNotes(source, located);
  return {
    source,
    tree,
    highlights: toHighlights(located, visible),
    ...notes,
    containers: toContainers(index),
    visible,
    atoms: [...index.atoms, ...math],
    math,
    hidden,
    spans: index.spans
  };
}
