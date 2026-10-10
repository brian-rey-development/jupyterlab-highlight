import type { TranslationBundle } from '@jupyterlab/translation';
import {
  highlightMarkdown,
  IAnalysis,
  IHighlight,
  mayContainSyntax
} from '../core';
import type { IHighlightInfo } from '../tokens';
import type { RenderedHosts } from './hosts';
import { ISegment, segmentOrNull, textSegment } from './segments';
import type { IDocumentAdapter, IMarkdownSource } from './sources';

export interface ISkippedSource {
  /** Index of the source, the cell index for a notebook. */
  readonly index: number;
}

function noteInfo(
  segment: ISegment,
  highlight: IHighlight
): Pick<IHighlightInfo, 'note' | 'noteMissing'> {
  const link = highlight.note;
  const { definitions } = segment.analysis;
  const definition = link ? definitions.get(link.identifier) : undefined;
  return {
    note: definition?.markdown ?? null,
    noteMissing: link !== null && definition === undefined
  };
}

export function highlightInfo(
  path: string,
  segment: ISegment,
  highlight: IHighlight,
  defaultColor: string
): IHighlightInfo {
  return {
    path,
    sourceIndex: segment.source.index,
    index: highlight.index,
    text: highlight.text,
    markdown: highlightMarkdown(segment.analysis, highlight.index),
    color: highlight.color ?? defaultColor,
    ...noteInfo(segment, highlight)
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

export function hasAnyHighlight(
  adapter: IDocumentAdapter,
  hosts: RenderedHosts
): boolean {
  return adapter
    .sources()
    .some(
      source =>
        mayContainSyntax(source.text()) &&
        textSegment(source, hosts).analysis.highlights.length > 0
    );
}

export function skippedSources(
  adapter: IDocumentAdapter,
  hosts: RenderedHosts
): ISkippedSource[] {
  return adapter
    .sources()
    .filter(
      source =>
        mayContainSyntax(source.text()) && segmentOrNull(source, hosts) === null
    )
    .map(source => ({ index: source.index }));
}

/** "Cell 3, Cell 7" for a notebook, "the document" for a file. */
export function skippedNames(
  trans: TranslationBundle,
  isNotebook: boolean,
  skipped: readonly ISkippedSource[]
): string {
  if (!isNotebook) {
    return trans.__('the document');
  }
  return skipped.map(s => trans.__('Cell %1', s.index + 1)).join(', ');
}

export function noteOf(analysis: IAnalysis, index: number): string {
  const link = analysis.highlights[index]?.note;
  return link
    ? (analysis.definitions.get(link.identifier)?.markdown ?? '')
    : '';
}
