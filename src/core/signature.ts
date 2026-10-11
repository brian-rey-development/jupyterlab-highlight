import type { Nodes, Text } from 'mdast';
import type { IAnalysis } from './model';
import { renderView } from './renderview';
import { childrenOf, nodeRange } from './tree';
import { MASK_ON } from './mask';

const IGNORED_KEYS = new Set(['type', 'children', 'position', 'value', 'data']);

function visibleValue(analysis: IAnalysis, node: Text): string {
  const spans = analysis.spans.get(node) ?? [];
  return spans
    .map((span, index) =>
      analysis.hidden[span.start] === MASK_ON ? '' : node.value[index]
    )
    .join('');
}

function properties(node: Nodes): string {
  const entries = Object.entries(node)
    .filter(([key]) => !IGNORED_KEYS.has(key))
    .sort(([a], [b]) => a.localeCompare(b));
  const value =
    'value' in node && node.type !== 'text' ? node.value : undefined;
  return JSON.stringify({ ...Object.fromEntries(entries), value });
}

/* Orphans are escaped in the view, so a definition left in it renders as
   nothing, as marked reads it as a link definition. */
function isHiddenSyntax(analysis: IAnalysis, node: Nodes): boolean {
  return (
    node.type === 'footnoteDefinition' ||
    (node.type === 'footnoteReference' &&
      analysis.hidden[nodeRange(node).start] === MASK_ON)
  );
}

interface IFrame {
  readonly node: Nodes;
  readonly children: readonly Nodes[];
  readonly parts: string[];
  next: number;
}

function openFrame(node: Nodes): IFrame {
  return { node, children: childrenOf(node), parts: [], next: 0 };
}

function appendText(parts: string[], text: string): void {
  const last = parts.length - 1;
  if (last >= 0 && parts[last].startsWith('"')) {
    parts[last] = JSON.stringify(JSON.parse(parts[last]) + text);
  } else {
    parts.push(JSON.stringify(text));
  }
}

/** Consumes children until one needs its own frame, and returns it. */
function nextNested(analysis: IAnalysis, frame: IFrame): Nodes | null {
  while (frame.next < frame.children.length) {
    const child = frame.children[frame.next];
    frame.next += 1;
    if (child.type === 'text') {
      appendText(frame.parts, visibleValue(analysis, child));
    } else if (!isHiddenSyntax(analysis, child)) {
      return child;
    }
  }
  return null;
}

function close(frame: IFrame): string {
  const parts = frame.parts.filter(part => part !== '""');
  return `${frame.node.type}${properties(frame.node)}[${parts.join(',')}]`;
}

function serialize(analysis: IAnalysis, root: Nodes): string {
  const stack = [openFrame(root)];
  for (;;) {
    const top = stack[stack.length - 1];
    const nested = nextNested(analysis, top);
    if (nested) {
      stack.push(openFrame(nested));
      continue;
    }
    stack.pop();
    const done = close(top);
    if (stack.length === 0) {
      return done;
    }
    stack[stack.length - 1].parts.push(done);
  }
}

/**
 * Serialization of the structure of the rendered view (see `renderView`)
 * with every trace of highlight syntax removed. Two sources with equal signatures render the same apart
 * from highlights, which is how edits prove they did not change how the
 * surrounding markdown parses.
 */
export function structureSignature(analysis: IAnalysis): string {
  const view = renderView(analysis);
  return view === null
    ? `unviewable:${analysis.source}`
    : serialize(view, view.tree);
}
