import {
  alignRendered,
  frontMatterLength,
  IAnalysis,
  IRange,
  mapRenderedRange,
  overlaps,
  renderedOffset,
  wholeRange
} from '../core';
import { renderedTokens, selectedTokenRange, tokenChars } from '../dom/text';
import { analysisFor, tryAnalysisFor } from './analysis';
import { Classes } from './constants';
import type { RenderedHosts } from './hosts';
import { markTarget } from './marks';
import type { CaptureFailure } from './messages';
import type { IDocumentAdapter, IMarkdownSource } from './sources';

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

export interface ICapture {
  readonly adapter: IDocumentAdapter;
  readonly segments: readonly ISegment[];
  readonly text: string;
  readonly failure: CaptureFailure | null;
}

const MIN_SOURCES_FOR_GAP = 2;

function offsetIn(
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

type SegmentResult = ISegment | CaptureFailure | null;

function touchedBy(analysis: IAnalysis, range: IRange): number[] {
  return analysis.highlights
    .filter(h => overlaps(wholeRange(h), range))
    .map(h => h.index);
}

function hostSnapshot(
  source: IMarkdownSource,
  host: HTMLElement,
  hosts: RenderedHosts
): Omit<ISegment, 'range' | 'touched'> | CaptureFailure {
  const state = hosts.get(host);
  if (!state) {
    return 'not-rendered';
  }
  const text = source.text();
  const offset = offsetIn(source, text, state.source);
  return offset === null
    ? 'stale'
    : { source, text, offset, analysis: state.analysis() };
}

function alignSelection(
  host: HTMLElement,
  range: Range,
  analysis: IAnalysis
): IRange | 'blank' | 'unmapped' | null {
  const tokens = renderedTokens(host);
  const selected = selectedTokenRange(tokens, range);
  if (!selected) {
    return null;
  }
  const chars = tokenChars(tokens);
  const { visible } = analysis;
  const map = alignRendered(chars, visible);
  const first = selected.first;
  const mapped =
    map && mapRenderedRange(chars, map, visible, first, selected.last);
  return !mapped || mapped === 'unmatched' ? 'unmapped' : mapped;
}

function mapSelection(
  host: HTMLElement,
  range: Range,
  analysis: IAnalysis
): IRange | 'unmapped' | null {
  const mapped = alignSelection(host, range, analysis);
  return mapped === 'blank' ? null : mapped;
}

function selectedSegment(
  source: IMarkdownSource,
  range: Range,
  hosts: RenderedHosts
): SegmentResult {
  const host = source.host();
  if (!host || !range.intersectsNode(host)) {
    return null;
  }
  const snapshot = hostSnapshot(source, host, hosts);
  if (typeof snapshot === 'string') {
    return snapshot;
  }
  const mapped = mapSelection(host, range, snapshot.analysis);
  if (typeof mapped === 'string' || mapped === null) {
    return mapped;
  }
  const touched = touchedBy(snapshot.analysis, mapped);
  return { ...snapshot, range: mapped, touched };
}

function gapFailure(
  sources: readonly IMarkdownSource[],
  results: readonly SegmentResult[]
): CaptureFailure | null {
  const hit = results.flatMap((r, i) => (r === null ? [] : [i]));
  if (hit.length < MIN_SOURCES_FOR_GAP) {
    return null;
  }
  const between = sources.slice(hit[0] + 1, hit[hit.length - 1]);
  return between.some(s => s.host() === null) ? 'not-rendered' : null;
}

function fromRange(
  adapter: IDocumentAdapter,
  range: Range,
  hosts: RenderedHosts
): ICapture {
  const sources = adapter.sources();
  const results = sources.map(source => selectedSegment(source, range, hosts));
  const failure =
    results.find((r): r is CaptureFailure => typeof r === 'string') ??
    gapFailure(sources, results);
  const segments = results.filter(
    (r): r is ISegment => typeof r === 'object' && r !== null
  );
  const text = range.toString();
  return { adapter, segments: failure ? [] : segments, text, failure };
}

function fromMark(
  adapter: IDocumentAdapter,
  mark: HTMLElement,
  hosts: RenderedHosts
): ICapture | null {
  const found = markTarget(adapter, hosts, mark);
  if (!found) {
    return null;
  }
  const snapshot = hostSnapshot(found.source, found.host, hosts);
  if (typeof snapshot === 'string') {
    return { adapter, segments: [], text: '', failure: snapshot };
  }
  const segment = { ...snapshot, range: null, touched: [found.index] };
  const text = mark.textContent ?? '';
  return { adapter, segments: [segment], text, failure: null };
}

/**
 * Turn the current DOM selection, or the highlight under `target` when
 * nothing is selected, into source segments. Returns null when the event
 * happened outside rendered markdown of this document.
 */
export function capture(
  adapter: IDocumentAdapter,
  hosts: RenderedHosts,
  selection: Selection | null,
  target: Element | null
): ICapture | null {
  const range =
    selection && !selection.isCollapsed && selection.rangeCount > 0
      ? selection.getRangeAt(0)
      : null;
  if (range && adapter.widget.node.contains(range.commonAncestorContainer)) {
    return fromRange(adapter, range, hosts);
  }
  const mark = target?.closest<HTMLElement>(`mark.${Classes.mark}`) ?? null;
  return mark && adapter.widget.node.contains(mark)
    ? fromMark(adapter, mark, hosts)
    : null;
}
