import {
  alignRendered,
  analyze,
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

/** Segment for a whole source built from its text alone, no DOM needed. */
export function textSegment(source: IMarkdownSource): ISegment {
  const text = source.text();
  const offset = source.isCell ? 0 : frontMatterLength(text);
  const analysis = analyze(text.slice(offset));
  return { source, text, offset, analysis, range: null, touched: [] };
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
  const offset = renderedOffset(text, state.source);
  return offset === null
    ? 'stale'
    : { source, text, offset, analysis: state.analysis() };
}

function mapSelection(
  host: HTMLElement,
  range: Range,
  analysis: IAnalysis
): IRange | 'unmapped' | null {
  const tokens = renderedTokens(host);
  const selected = selectedTokenRange(tokens, range);
  if (!selected) {
    return null;
  }
  const chars = tokenChars(tokens);
  const visible = analysis.visible;
  const map = alignRendered(chars, visible);
  const mapped =
    map && mapRenderedRange(chars, map, visible, selected.first, selected.last);
  if (!mapped || mapped === 'unmatched') {
    return 'unmapped';
  }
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

function fromRange(
  adapter: IDocumentAdapter,
  range: Range,
  hosts: RenderedHosts
): ICapture {
  const results = adapter
    .sources()
    .map(source => selectedSegment(source, range, hosts));
  const failure =
    results.find((r): r is CaptureFailure => typeof r === 'string') ?? null;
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
  const host = mark.closest<HTMLElement>(`.${Classes.rendered}`);
  const source = host ? adapter.sourceOfNode(host) : null;
  const index = host ? (hosts.get(host)?.marks.indexOf(mark) ?? -1) : -1;
  if (!host || !source || index < 0) {
    return null;
  }
  const snapshot = hostSnapshot(source, host, hosts);
  if (typeof snapshot === 'string') {
    return { adapter, segments: [], text: '', failure: snapshot };
  }
  const segment = { ...snapshot, range: null, touched: [index] };
  return {
    adapter,
    segments: [segment],
    text: mark.textContent ?? '',
    failure: null
  };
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
