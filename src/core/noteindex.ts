import type { FootnoteDefinition, FootnoteReference } from 'mdast';
import { fillRange, MASK_ON } from './mask';
import type { IAnalysis, INoteDefinition } from './model';
import { parseDefinitionBody } from './notes';
import { IRange } from './range';
import type { IHighlightDraft } from './scan';
import { nodeRange, walk } from './tree';

export function hiddenMask(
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

function addSite(sites: Map<string, IRange[]>, id: string, range: IRange) {
  const known = sites.get(id);
  if (known) {
    known.push(range);
  } else {
    sites.set(id, [range]);
  }
}

function referenceSites(
  refs: readonly FootnoteReference[],
  drafts: readonly IHighlightDraft[]
): Map<string, IRange[]> {
  const sites = new Map<string, IRange[]>();
  refs.forEach(ref => addSite(sites, ref.identifier, nodeRange(ref)));
  const nodeStarts = new Set(refs.map(ref => nodeRange(ref).start));
  for (const { note } of drafts) {
    if (note && !nodeStarts.has(note.ref.start)) {
      addSite(sites, note.identifier, note.ref);
    }
  }
  return sites;
}

export function analyzeNotes(
  source: string,
  index: {
    readonly definitions: readonly FootnoteDefinition[];
    readonly refs: readonly FootnoteReference[];
  },
  drafts: readonly IHighlightDraft[]
) {
  const definitions = noteDefinitions(source, index.definitions);
  const sites = referenceSites(index.refs, drafts);
  const referenceCounts = new Map(
    [...sites].map(([id, list]) => [id, list.length])
  );
  const orphans = [...definitions.values()].filter(
    d => !referenceCounts.get(d.identifier)
  );
  return { definitions, orphans, referenceCounts, referenceSites: sites };
}

/** Every definition node of the given identifiers, duplicates included. */
export function definitionRanges(
  analysis: IAnalysis,
  identifiers: ReadonlySet<string>
): IRange[] {
  const ranges: IRange[] = [];
  walk(analysis.tree, node => {
    if (node.type !== 'footnoteDefinition') {
      return undefined;
    }
    if (identifiers.has(node.identifier)) {
      ranges.push(nodeRange(node));
    }
    return false;
  });
  return ranges;
}
