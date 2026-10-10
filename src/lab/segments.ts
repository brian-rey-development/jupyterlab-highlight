import { frontMatterLength, IAnalysis, IRange, renderedOffset } from '../core';
import { analysisFor, tryAnalysisFor } from './analysis';
import type { RenderedHosts } from './hosts';
import type { IMarkdownSource } from './sources';

/**
 * A snapshot of one source at capture time. Plans run against `analysis`
 * (the rendered part of the source); `offset` shifts their edits back into
 * the full text, and `text` lets actions refuse when the document changed.
 */
export interface ISegment {
  readonly source: IMarkdownSource;
  readonly text: string;
  readonly offset: number;
  readonly analysis: IAnalysis;
  /** Selected range in `analysis` coordinates, null for a clicked mark. */
  readonly range: IRange | null;
  /** Indices of the highlights the selection or click touches. */
  readonly touched: readonly number[];
}

/**
 * Where the markdown that a host rendered starts inside the current text
 * of its source, or null when the text no longer matches what was rendered.
 */
export function offsetIn(
  source: IMarkdownSource,
  text: string,
  rendered: string
): number | null {
  if (source.isCell) {
    return text === rendered ? 0 : null;
  }
  return renderedOffset(text, rendered);
}

function fileOffset(
  source: IMarkdownSource,
  text: string,
  hosts: RenderedHosts
): number {
  const host = source.host();
  const state = host ? hosts.get(host) : undefined;
  const rendered = state ? offsetIn(source, text, state.source) : null;
  if (rendered !== null) {
    return rendered;
  }
  return source.isCell ? 0 : frontMatterLength(text);
}

/**
 * Segment for a whole source built from its text. The front matter offset
 * comes from what the viewer rendered when it has rendered the source, else
 * from the text itself. Null when the source is too large to analyze.
 */
export function segmentOrNull(
  source: IMarkdownSource,
  hosts: RenderedHosts
): ISegment | null {
  const text = source.text();
  const offset = fileOffset(source, text, hosts);
  const analysis = tryAnalysisFor(text.slice(offset));
  return analysis
    ? { source, text, offset, analysis, range: null, touched: [] }
    : null;
}

/** Like `segmentOrNull`, with no highlights for a source too large to analyze. */
export function textSegment(
  source: IMarkdownSource,
  hosts: RenderedHosts
): ISegment {
  const found = segmentOrNull(source, hosts);
  if (found) {
    return found;
  }
  const text = source.text();
  const analysis = analysisFor('');
  return { source, text, offset: 0, analysis, range: null, touched: [] };
}
