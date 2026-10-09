import type { Nodes, Text } from 'mdast';
import type { IAnalysis } from './model';
import { childrenOf, nodeRange } from './tree';

const IGNORED_KEYS = new Set(['type', 'children', 'position', 'value', 'data']);
const HIGHLIGHT_ONLY = new Set(['footnoteReference', 'footnoteDefinition']);

function visibleValue(analysis: IAnalysis, node: Text): string {
  const spans = analysis.spans.get(node) ?? [];
  return spans
    .map((span, index) =>
      analysis.hidden[span.start] === 1 ? '' : node.value[index]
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

function isHiddenSyntax(analysis: IAnalysis, node: Nodes): boolean {
  return (
    HIGHLIGHT_ONLY.has(node.type) &&
    analysis.hidden[nodeRange(node).start] === 1
  );
}

function serializeChildren(analysis: IAnalysis, node: Nodes): string[] {
  const parts: string[] = [];
  for (const child of childrenOf(node)) {
    if (isHiddenSyntax(analysis, child)) {
      continue;
    }
    const text = child.type === 'text' ? visibleValue(analysis, child) : null;
    const last = parts.length - 1;
    if (text !== null && last >= 0 && parts[last].startsWith('"')) {
      parts[last] = JSON.stringify(JSON.parse(parts[last]) + text);
    } else if (text !== null) {
      parts.push(JSON.stringify(text));
    } else {
      parts.push(serialize(analysis, child));
    }
  }
  return parts.filter(part => part !== '""');
}

function serialize(analysis: IAnalysis, node: Nodes): string {
  const children = serializeChildren(analysis, node);
  return `${node.type}${properties(node)}[${children.join(',')}]`;
}

/**
 * Serialization of the document structure with every trace of highlight
 * syntax removed. Two sources with equal signatures render the same apart
 * from highlights, which is how edits prove they did not change how the
 * surrounding markdown parses.
 */
export function structureSignature(analysis: IAnalysis): string {
  return serialize(analysis, analysis.tree);
}
