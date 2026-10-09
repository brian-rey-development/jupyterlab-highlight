import type { Code, InlineCode, Nodes, Text } from 'mdast';
import { ICharSpan, mapValue } from './charmap';
import type { IVisibleToken } from './model';
import { IRange } from './range';
import { childrenOf, nodeRange } from './tree';

const FENCE = /^[ \t]*(`{3,}|~{3,})/;
const SKIPPED = new Set([
  'html',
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
    if (emitter.ctx.hidden[span.start] !== 1) {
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
  const spans = mapValue(emitter.ctx.source, body, node.value) ?? [];
  spans.forEach((span, index) => {
    emitter.out.push({
      kind: 'char',
      char: node.value[index],
      ...span,
      container
    });
  });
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
  if (emitter.ctx.hidden[nodeRange(node).start] === 1) {
    return true;
  }
  if (node.type === 'footnoteReference') {
    emitRaw(emitter, nodeRange(node), container);
    return true;
  }
  emitDefinitionLabel(emitter, node);
  return false;
}

function emitNode(
  emitter: IEmitter,
  node: Nodes,
  container: number | null
): void {
  const own = emitter.ctx.containers.get(node) ?? container;
  if (SKIPPED.has(node.type)) {
    return;
  }
  if (node.type === 'text') {
    return emitText(emitter, node, own);
  }
  if (node.type === 'inlineCode' || node.type === 'code') {
    return emitCode(emitter, node, node.type === 'code' ? null : own);
  }
  const isFootnote =
    node.type === 'footnoteReference' || node.type === 'footnoteDefinition';
  if (isFootnote && emitFootnote(emitter, node, own)) {
    return;
  }
  childrenOf(node).forEach(child => emitNode(emitter, child, own));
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
  emitNode(emitter, root, null);
  return emitter.out;
}

export function visibleText(
  tokens: readonly IVisibleToken[],
  within: IRange
): string {
  return tokens
    .filter(
      t => t.kind === 'char' && t.start >= within.start && t.end <= within.end
    )
    .map(t => (t.kind === 'char' ? t.char : ''))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}
