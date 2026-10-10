import { DEFAULT_COLOR, IHighlight } from '../core';
import type { IHighlightInfo } from '../tokens';
import { ISegment, textSegment } from './selection';
import type { IDocumentAdapter } from './sources';

function infoOf(
  path: string,
  segment: ISegment,
  highlight: IHighlight,
  defaultColor: string
): IHighlightInfo {
  const { source, definitions } = segment.analysis;
  const definition = highlight.note
    ? definitions.get(highlight.note.identifier)
    : undefined;
  return {
    path,
    sourceIndex: segment.source.index,
    index: highlight.index,
    text: highlight.text,
    markdown: source.slice(highlight.content.start, highlight.content.end),
    color: highlight.color ?? defaultColor,
    note: definition?.markdown ?? null,
    noteMissing: highlight.note !== null && definition === undefined
  };
}

export function segmentHighlights(
  path: string,
  segment: ISegment,
  defaultColor: string
): IHighlightInfo[] {
  return segment.analysis.highlights.map(highlight =>
    infoOf(path, segment, highlight, defaultColor)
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

export function listHighlights(
  adapter: IDocumentAdapter,
  defaultColor: string = DEFAULT_COLOR
): IHighlightInfo[] {
  return adapter
    .sources()
    .flatMap(source =>
      segmentHighlights(adapter.path, textSegment(source), defaultColor)
    );
}
