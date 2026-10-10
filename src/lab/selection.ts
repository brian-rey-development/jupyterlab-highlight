import { IAnalysis, IRange, overlaps, wholeRange } from '../core';
import { mapSelection } from '../dom/selection-map';
import { MARK_SELECTOR } from './constants';
import type { RenderedHosts } from './hosts';
import { markTarget } from './marks';
import type { CaptureFailure } from './messages';
import { ISegment, offsetIn } from './segments';
import type { IDocumentAdapter, IMarkdownSource } from './sources';

export { offsetIn, segmentOrNull, textSegment } from './segments';
export type { ISegment } from './segments';

export interface ICapture {
  readonly adapter: IDocumentAdapter;
  readonly segments: readonly ISegment[];
  readonly text: string;
  readonly failure: CaptureFailure | null;
}

export type NoteTarget = 'edit-mark' | 'new' | 'conflict';

const MIN_SOURCES_FOR_GAP = 2;
const MIN_NOTES_FOR_CONFLICT = 2;

function noteCount(capture: ICapture): number {
  return capture.segments.reduce(
    (total, s) =>
      total + s.touched.filter(i => s.analysis.highlights[i]?.note).length,
    0
  );
}

/**
 * Where an Add Note request goes. A selection touching exactly one
 * highlight edits it even when it also selects text, several noted
 * highlights cannot share one note, anything else starts a new one.
 */
export function noteTarget(capture: ICapture): NoteTarget {
  const [only] = capture.segments;
  const single = capture.segments.length === 1 && only.touched.length === 1;
  if (single) {
    return 'edit-mark';
  }
  return noteCount(capture) >= MIN_NOTES_FOR_CONFLICT ? 'conflict' : 'new';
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
  const mark = target?.closest<HTMLElement>(MARK_SELECTOR) ?? null;
  return mark && adapter.widget.node.contains(mark)
    ? fromMark(adapter, mark, hosts)
    : null;
}
