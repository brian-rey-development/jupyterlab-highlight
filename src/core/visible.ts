import type { Code, Html, InlineCode, Nodes, Text } from 'mdast';
import { ICharSpan, mapLiteral, referenceAt } from './charmap';
import { htmlTextIndices } from './htmltext';
import type { IVisibleToken } from './model';
import { IRange } from './range';
import { childrenOf, nodeRange } from './tree';
import { MASK_ON } from './mask';

const FENCE = /^[ \t]*(`{3,}|~{3,})/;
const SKIPPED = new Set([
  'image',
  'imageReference',
  'break',
  'thematicBreak',
  'definition',
  'yaml'
]);

export interface IVisibleContext {
  readonly source: string;
  readonly spans: ReadonlyMap<Text, readonly ICharSpan[]>;
  readonly hidden: Uint8Array;
  /** Math range index + 1 per offset, 0 outside math. */
  readonly mathAt: Int32Array;
  readonly math: readonly IRange[];
  readonly containers: ReadonlyMap<Nodes, number>;
}

interface IEmitter {
  readonly ctx: IVisibleContext;
  readonly out: IVisibleToken[];
  lastMath: number;
}

function pushChar(
  emitter: IEmitter,
  char: string,
  span: IRange,
  container: number | null
): void {
  const math = emitter.ctx.mathAt[span.start];
  if (math === 0) {
    emitter.out.push({ kind: 'char', char, ...span, container });
    return;
  }
  if (math !== emitter.lastMath) {
    emitter.out.push({
      kind: 'opaque',
      ...emitter.ctx.math[math - 1],
      container
    });
  }
  emitter.lastMath = math;
}

function emitText(
  emitter: IEmitter,
  node: Text,
  container: number | null
): void {
  const spans = emitter.ctx.spans.get(node) ?? [];
  spans.forEach((span, index) => {
    if (emitter.ctx.hidden[span.start] !== MASK_ON) {
      pushChar(emitter, node.value[index], span, container);
    }
  });
}

function codeBody(source: string, node: Code | InlineCode): IRange {
  const whole = nodeRange(node);
  const fenced = node.type === 'code' && FENCE.test(source.slice(whole.start));
  const lineEnd = source.indexOf('\n', whole.start);
  const start = fenced && lineEnd >= 0 ? lineEnd + 1 : whole.start;
  return { start, end: whole.end };
}

function emitCode(
  emitter: IEmitter,
  node: Code | InlineCode,
  container: number | null
): void {
  const body = codeBody(emitter.ctx.source, node);
  const spans = mapLiteral(emitter.ctx.source, body, node.value) ?? [];
  spans.forEach((span, index) => {
    emitter.out.push({
      kind: 'char',
      char: node.value[index],
      ...span,
      container
    });
  });
}

function pushForeign(emitter: IEmitter, char: string, span: IRange): void {
  emitter.out.push({ kind: 'foreign', char, ...span, container: null });
}

function emitHtml(emitter: IEmitter, node: Html): void {
  const { source } = emitter.ctx;
  const spans = mapLiteral(source, nodeRange(node), node.value) ?? [];
  const indices = htmlTextIndices(node.value);
  for (let i = 0; i < indices.length; i += 1) {
    const at = indices[i];
    const reference =
      node.value[at] === '&' ? referenceAt(node.value, at) : null;
    if (reference === null) {
      pushForeign(emitter, node.value[at], spans[at]);
      continue;
    }
    const last = spans[reference.end - 1];
    for (const char of reference.text.split('')) {
      pushForeign(emitter, char, { start: spans[at].start, end: last.end });
    }
    i += reference.end - at - 1;
  }
}

function emitRaw(
  emitter: IEmitter,
  span: IRange,
  container: number | null
): void {
  for (let at = span.start; at < span.end; at += 1) {
    const char = emitter.ctx.source[at];
    pushChar(emitter, char, { start: at, end: at + 1 }, container);
  }
}

function emitDefinitionLabel(emitter: IEmitter, node: Nodes): void {
  const whole = nodeRange(node);
  const first = childrenOf(node)[0];
  const end = first ? nodeRange(first).start : whole.end;
  emitRaw(emitter, { start: whole.start, end }, null);
}

function emitFootnote(
  emitter: IEmitter,
  node: Nodes,
  container: number | null
): boolean {
  if (emitter.ctx.hidden[nodeRange(node).start] === MASK_ON) {
    return true;
  }
  if (node.type === 'footnoteReference') {
    emitRaw(emitter, nodeRange(node), container);
    return true;
  }
  emitDefinitionLabel(emitter, node);
  return false;
}

interface IFrame {
  readonly node: Nodes;
  readonly container: number | null;
}

function isFootnoteNode(node: Nodes): boolean {
  return (
    node.type === 'footnoteReference' || node.type === 'footnoteDefinition'
  );
}

type Leaf = Text | Html | Code | InlineCode;

function isLeaf(node: Nodes): node is Leaf {
  return ['text', 'html', 'inlineCode', 'code'].includes(node.type);
}

function emitLeaf(
  emitter: IEmitter,
  node: Leaf,
  container: number | null
): void {
  if (node.type === 'text') {
    emitText(emitter, node, container);
  } else if (node.type === 'html') {
    emitHtml(emitter, node);
  } else {
    emitCode(emitter, node, node.type === 'code' ? null : container);
  }
}

/** Emits what `node` itself shows and returns whether to visit its children. */
function emitNode(
  emitter: IEmitter,
  node: Nodes,
  container: number | null
): boolean {
  if (SKIPPED.has(node.type)) {
    return false;
  }
  if (isLeaf(node)) {
    emitLeaf(emitter, node, container);
    return false;
  }
  return !(isFootnoteNode(node) && emitFootnote(emitter, node, container));
}

function emitTree(emitter: IEmitter, root: Nodes): void {
  const stack: IFrame[] = [{ node: root, container: null }];
  for (let frame = stack.pop(); frame; frame = stack.pop()) {
    const own = emitter.ctx.containers.get(frame.node) ?? frame.container;
    if (emitNode(emitter, frame.node, own)) {
      const children = childrenOf(frame.node);
      for (let i = children.length - 1; i >= 0; i -= 1) {
        stack.push({ node: children[i], container: own });
      }
    }
  }
}

function sortedByStart(tokens: IVisibleToken[]): IVisibleToken[] {
  const ordered = tokens.every(
    (t, i) => i === 0 || tokens[i - 1].start <= t.start
  );
  return ordered ? tokens : tokens.sort((a, b) => a.start - b.start);
}

/**
 * The text a reader sees once the document is rendered, in order, with
 * every character tied to the source range that produced it. Math is
 * collapsed into opaque tokens because its rendered form is not text.
 */
export function visibleTokens(
  ctx: IVisibleContext,
  root: Nodes
): IVisibleToken[] {
  const emitter: IEmitter = { ctx, out: [], lastMath: 0 };
  emitTree(emitter, root);
  return sortedByStart(emitter.out);
}
