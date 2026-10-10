import type { FootnoteReference, Nodes, Text } from 'mdast';
import type { ICharSpan } from './charmap';
import type { INoteLink } from './model';
import { appendAll } from './list';
import { IRange } from './range';
import {
  colorPrefixAt,
  danglingReferenceAt,
  MARKER,
  MARKER_CHAR,
  normalizeLabel,
  WHITESPACE
} from './syntax';
import { childrenOf, isPhrasingParent, nodeRange } from './tree';
import { MASK_ON } from './mask';

const LOOKAHEAD = 80;

export interface IScanContext {
  readonly source: string;
  /** 1 at offsets holding a literal text character outside math. */
  readonly literal: Uint8Array;
  readonly spans: ReadonlyMap<Text, readonly ICharSpan[]>;
  readonly refsByStart: ReadonlyMap<number, FootnoteReference>;
  readonly definitions: ReadonlySet<string>;
}

export interface IHighlightDraft {
  readonly open: IRange;
  readonly close: IRange;
  readonly color: string | null;
  readonly note: INoteLink | null;
}

interface IRun {
  readonly start: number;
  readonly end: number;
  readonly canOpen: boolean;
  readonly canClose: boolean;
}

function isLiteralRange(
  ctx: IScanContext,
  start: number,
  end: number
): boolean {
  for (let at = start; at < end; at += 1) {
    if (ctx.literal[at] !== MASK_ON) {
      return false;
    }
  }
  return true;
}

function isSpace(char: string | undefined): boolean {
  return char === undefined || WHITESPACE.test(char);
}

function makeRun(ctx: IScanContext, start: number, end: number): IRun {
  const before = ctx.source[start - 1];
  const after = ctx.source[end];
  return {
    start,
    end,
    canOpen: !isSpace(after) && after !== MARKER_CHAR,
    canClose: !isSpace(before) && before !== MARKER_CHAR
  };
}

function runEnd(source: string, start: number): number {
  let end = start;
  while (source[end] === MARKER_CHAR) {
    end += 1;
  }
  return end;
}

function runsInText(ctx: IScanContext, node: Text): IRun[] {
  const runs: IRun[] = [];
  for (const { start } of ctx.spans.get(node) ?? []) {
    const startsRun =
      ctx.literal[start] === MASK_ON &&
      ctx.source[start] === MARKER_CHAR &&
      ctx.source[start - 1] !== MARKER_CHAR;
    const end = startsRun ? runEnd(ctx.source, start) : start;
    if (end - start === MARKER.length && isLiteralRange(ctx, start, end)) {
      runs.push(makeRun(ctx, start, end));
    }
  }
  return runs;
}

function colorOf(ctx: IScanContext, open: IRun, close: IRun) {
  const text = ctx.source.slice(open.end, open.end + LOOKAHEAD);
  const prefix = colorPrefixAt(text);
  const end = open.end + prefix.length;
  const usable =
    prefix.length > 0 &&
    end < close.start &&
    isLiteralRange(ctx, open.end, end);
  return usable ? { name: prefix.name, end } : { name: null, end: open.end };
}

function noteAfter(ctx: IScanContext, at: number): INoteLink | null {
  const ref = ctx.refsByStart.get(at);
  if (ref?.position?.end.offset !== undefined) {
    const end = ref.position.end.offset;
    const label = ref.label ?? ref.identifier;
    return { label, identifier: ref.identifier, ref: { start: at, end } };
  }
  const label = danglingReferenceAt(ctx.source.slice(at, at + LOOKAHEAD));
  const end = at + (label?.length ?? 0) + '[^]'.length;
  const valid =
    label !== null &&
    isLiteralRange(ctx, at, end) &&
    !ctx.definitions.has(normalizeLabel(label));
  return valid
    ? { label, identifier: normalizeLabel(label), ref: { start: at, end } }
    : null;
}

function toDraft(ctx: IScanContext, open: IRun, close: IRun): IHighlightDraft {
  const color = colorOf(ctx, open, close);
  return {
    open: { start: open.start, end: color.end },
    close: { start: close.start, end: close.end },
    color: color.name,
    note: noteAfter(ctx, close.end)
  };
}

function pairRuns(ctx: IScanContext, runs: readonly IRun[]): IHighlightDraft[] {
  const drafts: IHighlightDraft[] = [];
  let opener: IRun | null = null;
  for (const run of runs) {
    if (opener !== null && run.canClose) {
      drafts.push(toDraft(ctx, opener, run));
      opener = null;
    } else if (run.canOpen) {
      opener = run;
    }
  }
  return drafts;
}

const LINK_OPEN = '[';

/* Links written as a bare URL or `<url>` have their text taken from the
   address, so a `==` inside it is part of the URL and not a marker. */
function isScannable(ctx: IScanContext, node: Nodes): boolean {
  return (
    isPhrasingParent(node) &&
    (node.type !== 'link' || ctx.source[nodeRange(node).start] === LINK_OPEN)
  );
}

/**
 * Find highlights among the direct children of `parent`, recursing into
 * inline parents (emphasis, links...). Markers only pair with markers
 * that share the same parent, so the output is always well nested.
 */
export function scanPhrasing(
  ctx: IScanContext,
  parent: Nodes
): IHighlightDraft[] {
  const runs: IRun[] = [];
  const nested: IHighlightDraft[] = [];
  for (const child of childrenOf(parent)) {
    if (child.type === 'text') {
      appendAll(runs, runsInText(ctx, child));
    } else if (isScannable(ctx, child)) {
      appendAll(nested, scanPhrasing(ctx, child));
    }
  }
  return [...pairRuns(ctx, runs), ...nested];
}
