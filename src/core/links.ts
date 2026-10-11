import type { Nodes } from 'mdast';
import { isTooCostly } from './cost';
import { parseMarkdown, walk } from './tree';

export interface INoteLinkTarget {
  readonly text: string;
  readonly url: string;
}

const MAX_LINKS = 20;
const MAX_NOTE_LENGTH = 50_000;
const SAFE_URL = /^(?:https?:|mailto:)/i;
const TEXT_TYPES = new Set(['text', 'inlineCode']);

function textOf(node: Nodes): string {
  let text = '';
  walk(node, child => {
    if (TEXT_TYPES.has(child.type) && 'value' in child) {
      text += child.value;
    }
  });
  return text.trim();
}

function definitionUrls(tree: Nodes): Map<string, string> {
  const urls = new Map<string, string>();
  walk(tree, node => {
    if (node.type === 'definition' && !urls.has(node.identifier)) {
      urls.set(node.identifier, node.url);
    }
  });
  return urls;
}

function targetOf(
  node: Nodes,
  urls: ReadonlyMap<string, string>
): INoteLinkTarget | null {
  if (node.type === 'link') {
    return { url: node.url, text: textOf(node) };
  }
  const url = node.type === 'linkReference' ? urls.get(node.identifier) : null;
  return url ? { url, text: textOf(node) } : null;
}

function collect(tree: Nodes): INoteLinkTarget[] {
  const urls = definitionUrls(tree);
  const seen = new Set<string>();
  const found: INoteLinkTarget[] = [];
  walk(tree, node => {
    const target = targetOf(node, urls);
    const key = target ? `${target.url}\n${target.text}` : '';
    if (target && SAFE_URL.test(target.url) && !seen.has(key)) {
      seen.add(key);
      found.push({ url: target.url, text: target.text || target.url });
    }
    return found.length < MAX_LINKS;
  });
  return found.slice(0, MAX_LINKS);
}

/**
 * The web and mail links written in a note, in order, without duplicates and
 * at most twenty. Returns an empty list for notes too large or costly to
 * parse, and when parsing fails for any reason.
 */
export function linksOf(markdown: string): INoteLinkTarget[] {
  if (markdown.length > MAX_NOTE_LENGTH || isTooCostly(markdown)) {
    return [];
  }
  try {
    return collect(parseMarkdown(markdown));
  } catch {
    return [];
  }
}
