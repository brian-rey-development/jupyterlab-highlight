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
import { Classes } from './constants';
import type { CaptureFailure } from './messages';
import type { RenderedHosts } from './renderer';
import { analysisOrEmpty } from './analysis';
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
  /** Selected text as the reader sees it. */
  readonly text: string;
  readonly failure: CaptureFailure | null;
}

function fallbackOffset(source: IMarkdownSource, text: string): number {
  return source.isCell ? 0 : frontMatterLength(text);
}

function fileOffset(
  source: IMarkdownSource,
  text: string,
  hosts: RenderedHosts | undefined
): number {
  const host = hosts ? source.host() : null;
  const state = host ? hosts?.get(host) : undefined;
  const rendered = state ? renderedOffset(text, state.source) : null;
  return rendered ?? fallbackOffset(source, text);
}

/**
 * Segment for a whole source built from its text. With `hosts` the front
 * matter offset comes from what the viewer rendered, otherwise from the
 * text itself. Sources too large to analyze list no highlights.
 */
export function textSegment(
  source: IMarkdownSource,
  hosts?: RenderedHosts
): ISegment {
  const text = source.text();
  const offset = fileOffset(source, text, hosts);
  const analysis = analysisOrEmpty(text.slice(offset));
  return { source, text, offset, analysis, range: null, touched: [] };
}

type SegmentResult = ISegment | CaptureFailure | null;

function touchedBy(analysis: IAnalysis, range: IRange): number[] {
  return analysis.highlights
    .filter(h => overlaps(wholeRange(h), range))
    .map(h => h.index);
}

function cellOffset(text: string, rendered: string): number | null {
  return text === rendered ? 0 : null;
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
  const offset = source.isCell
    ? cellOffset(text, state.source)
    : renderedOffset(text, state.source);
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
  if (hit.length < 2) {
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

function markLocation(
  adapter: IDocumentAdapter,
  mark: HTMLElement,
  hosts: RenderedHosts
): { host: HTMLElement; source: IMarkdownSource; index: number } | null {
  const host = mark.closest<HTMLElement>(`.${Classes.rendered}`);
  const source = host ? adapter.sourceOfNode(host) : null;
  const index = host ? (hosts.get(host)?.marks.indexOf(mark) ?? -1) : -1;
  return host && source && index >= 0 ? { host, source, index } : null;
}

function fromMark(
  adapter: IDocumentAdapter,
  mark: HTMLElement,
  hosts: RenderedHosts
): ICapture | null {
  const found = markLocation(adapter, mark, hosts);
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
