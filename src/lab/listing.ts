import { IAnalysis, IHighlight, mayContainSyntax } from '../core';
import type { IHighlightInfo } from '../tokens';
import type { RenderedHosts } from './hosts';
import { ISegment, segmentOrNull, textSegment } from './selection';
import type { IDocumentAdapter, IMarkdownSource } from './sources';

export function highlightInfo(
  path: string,
  segment: ISegment,
  highlight: IHighlight,
  defaultColor: string
): IHighlightInfo {
  const { source, definitions } = segment.analysis;
  const link = highlight.note;
  const definition = link ? definitions.get(link.identifier) : undefined;
  return {
    path,
    sourceIndex: segment.source.index,
    index: highlight.index,
    text: highlight.text,
    markdown: source.slice(highlight.content.start, highlight.content.end),
    color: highlight.color ?? defaultColor,
    note: definition?.markdown ?? null,
    noteMissing: link !== null && definition === undefined
  };
}

export function segmentHighlights(
  path: string,
  segment: ISegment,
  defaultColor: string
): IHighlightInfo[] {
  return segment.analysis.highlights.map(highlight =>
    highlightInfo(path, segment, highlight, defaultColor)
  );
}

export function touchedHighlights(
  path: string,
  segments: readonly ISegment[],
  defaultColor: string
): IHighlightInfo[] {
  return segments.flatMap(segment =>
    segmentHighlights(path, segment, defaultColor).filter(info =>
      segment.touched.includes(info.index)
    )
  );
}

function sourceHighlights(
  path: string,
  source: IMarkdownSource,
  defaultColor: string,
  hosts: RenderedHosts
): IHighlightInfo[] {
  if (!mayContainSyntax(source.text())) {
    return [];
  }
  return segmentHighlights(path, textSegment(source, hosts), defaultColor);
}

export function listHighlights(
  adapter: IDocumentAdapter,
  defaultColor: string,
  hosts: RenderedHosts
): IHighlightInfo[] {
  return adapter
    .sources()
    .flatMap(source =>
      sourceHighlights(adapter.path, source, defaultColor, hosts)
    );
}

export function skippedSources(
  adapter: IDocumentAdapter,
  hosts: RenderedHosts
): number {
  return adapter
    .sources()
    .filter(
      source =>
        mayContainSyntax(source.text()) && segmentOrNull(source, hosts) === null
    ).length;
}

export function noteOf(analysis: IAnalysis, index: number): string {
  const link = analysis.highlights[index]?.note;
  return link
    ? (analysis.definitions.get(link.identifier)?.markdown ?? '')
    : '';
}
