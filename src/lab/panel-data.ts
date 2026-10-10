import { frontMatterLength, tryAnalyze } from '../core';
import type { IHighlight } from '../core';
import type { IHighlightInfo } from '../tokens';
import { highlightInfo } from './listing';
import type { ISegment } from './selection';
import type { IDocumentAdapter, IMarkdownSource } from './sources';

/** A listed highlight with the snapshot of the source it was read from. */
export interface IRow {
  readonly key: string;
  readonly info: IHighlightInfo;
  readonly segment: ISegment;
}

export interface IOrphanRow {
  readonly key: string;
  readonly segment: ISegment;
  readonly identifier: string;
  readonly label: string;
  readonly markdown: string;
}

export interface IPanelData {
  readonly adapter: IDocumentAdapter | null;
  readonly rows: readonly IRow[];
  readonly orphans: readonly IOrphanRow[];
  /** Sources that were too large or too deeply nested to analyze. */
  readonly skipped: number;
}

export const EMPTY_DATA: IPanelData = {
  adapter: null,
  rows: [],
  orphans: [],
  skipped: 0
};

function analyzeSource(source: IMarkdownSource, text: string): ISegment | null {
  const offset = source.isCell ? 0 : frontMatterLength(text);
  const analysis = tryAnalyze(text.slice(offset));
  return analysis
    ? { source, text, offset, analysis, range: null, touched: [] }
    : null;
}

/** One analysis per source, reused while the source text is unchanged. */
export class SegmentCache {
  private readonly _entries = new Map<number, ISegment>();

  segmentOf(source: IMarkdownSource): ISegment | null {
    const text = source.text();
    const cached = this._entries.get(source.index);
    if (cached?.text === text) {
      return { ...cached, source };
    }
    const segment = analyzeSource(source, text);
    if (segment) {
      this._entries.set(source.index, segment);
    } else {
      this._entries.delete(source.index);
    }
    return segment;
  }

  clear(): void {
    this._entries.clear();
  }
}

function rowOf(
  path: string,
  segment: ISegment,
  highlight: IHighlight,
  defaultColor: string
): IRow {
  return {
    key: `${segment.source.index}:${highlight.open.start}`,
    info: highlightInfo(path, segment, highlight, defaultColor),
    segment
  };
}

function orphansOf(segment: ISegment): IOrphanRow[] {
  return segment.analysis.orphans.map(def => ({
    key: `${segment.source.index}:${def.identifier}`,
    segment,
    identifier: def.identifier,
    label: def.label,
    markdown: def.markdown
  }));
}

function rowsOf(path: string, segment: ISegment, defaultColor: string): IRow[] {
  return segment.analysis.highlights.map(highlight =>
    rowOf(path, segment, highlight, defaultColor)
  );
}

export function collect(
  adapter: IDocumentAdapter | null,
  cache: SegmentCache,
  defaultColor: string
): IPanelData {
  if (!adapter) {
    return EMPTY_DATA;
  }
  const segments = adapter.sources().map(source => cache.segmentOf(source));
  const found = segments.filter((s): s is ISegment => s !== null);
  return {
    adapter,
    rows: found.flatMap(s => rowsOf(adapter.path, s, defaultColor)),
    orphans: found.flatMap(orphansOf),
    skipped: segments.length - found.length
  };
}
