import type { Nodes, Root } from 'mdast';
import { fillRange, MASK_OFF, MASK_ON } from './mask';
import { findMathRanges } from './math';
import type { IAnalysis, IContainer, IHighlight, VisibleToken } from './model';
import { analyzeNotes, hiddenMask } from './noteindex';
import { IRange } from './range';
import { IHighlightDraft, IScanContext, scanPhrasing } from './scan';
import { indexTree, ITreeIndex } from './treeindex';
import { nodeRange, parseMarkdown } from './tree';
import { visibleTokens } from './visible';
import { visibleText } from './visibletext';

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

function visibleOf(source: string, located: ILocated): VisibleToken[] {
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
  source: string,
  located: ILocated,
  visible: readonly VisibleToken[]
): IHighlight[] {
  return located.found.map(({ draft, node }, i) => {
    const content = { start: draft.open.end, end: draft.close.start };
    const container = located.containerIds.get(node) ?? -1;
    return {
      ...draft,
      index: i,
      content,
      container,
      text: visibleText(visible, content, source)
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

function notesOf(source: string, located: ILocated) {
  const drafts = located.found.map(f => f.draft);
  return analyzeNotes(source, located.index, drafts);
}

/**
 * Parse `source` and locate every highlight, note and visible character.
 * Pure and deterministic, the same source always yields the same result.
 */
export function analyze(source: string): IAnalysis {
  const located = locate(source);
  const { tree, index, math, hidden } = located;
  const visible = visibleOf(source, located);
  return {
    source,
    tree,
    highlights: toHighlights(source, located, visible),
    ...notesOf(source, located),
    containers: toContainers(index),
    visible,
    atoms: [...index.atoms, ...math],
    math,
    hidden,
    spans: index.spans
  };
}
