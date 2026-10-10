import { IHighlight, mayContainSyntax } from '../core';
import type { IHighlightInfo } from '../tokens';
import { highlightInfo } from './listing';
import type { RenderedHosts } from './hosts';
import { ISegment, segmentOrNull } from './selection';
import type { IDocumentAdapter, IMarkdownSource } from './sources';
import {
  SEGMENT_CACHE_MAX_CHARS,
  SEGMENT_CACHE_MAX_ENTRIES
} from './ui-constants';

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
  /** Indices of the sources too large to analyze. */
  readonly skipped: readonly number[];
}

export const EMPTY_DATA: IPanelData = {
  adapter: null,
  rows: [],
  orphans: [],
  skipped: []
};

/**
 * One analysis per source, reused while the source text is unchanged. The
 * oldest entries go first once the count or the total text length is over
 * its bound.
 */
export class SegmentCache {
  private readonly _entries = new Map<number, ISegment>();
  private _chars = 0;

  constructor(
    private readonly _hosts: RenderedHosts,
    private readonly _maxEntries = SEGMENT_CACHE_MAX_ENTRIES,
    private readonly _maxChars = SEGMENT_CACHE_MAX_CHARS
  ) {}

  get size(): number {
    return this._entries.size;
  }

  segmentOf(source: IMarkdownSource): ISegment | null {
    const text = source.text();
    const cached = this._entries.get(source.index);
    if (cached?.text === text) {
      this._store(source.index, cached);
      return { ...cached, source };
    }
    const segment = segmentOrNull(source, this._hosts);
    if (segment) {
      this._store(source.index, segment);
    } else {
      this._drop(source.index);
    }
    return segment;
  }

  clear(): void {
    this._entries.clear();
    this._chars = 0;
  }

  private _drop(index: number): void {
    this._chars -= this._entries.get(index)?.text.length ?? 0;
    this._entries.delete(index);
  }

  private _store(index: number, segment: ISegment): void {
    this._drop(index);
    this._entries.set(index, segment);
    this._chars += segment.text.length;
    while (
      this._entries.size > this._maxEntries ||
      this._chars > this._maxChars
    ) {
      const [oldest] = this._entries.keys();
      this._drop(oldest);
    }
  }
}

function rowOf(
  path: string,
  segment: ISegment,
  highlight: IHighlight,
  defaultColor: string
): IRow {
  // The ordinal survives edits above the highlight, an offset would remount
  // the row and drop a draft note.
  return {
    key: `${segment.source.index}:${highlight.index}`,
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

function needsSegment(source: IMarkdownSource): boolean {
  return mayContainSyntax(source.text());
}

export function collect(
  adapter: IDocumentAdapter | null,
  cache: SegmentCache,
  defaultColor: string
): IPanelData {
  if (!adapter) {
    return EMPTY_DATA;
  }
  const sources = adapter.sources().filter(needsSegment);
  const segments = sources.map(source => cache.segmentOf(source));
  const found = segments.filter((s): s is ISegment => s !== null);
  return {
    adapter,
    rows: found.flatMap(s => rowsOf(adapter.path, s, defaultColor)),
    orphans: found.flatMap(orphansOf),
    skipped: sources.filter((_, i) => segments[i] === null).map(s => s.index)
  };
}
