import { IHighlight, mayContainSyntax } from '../core';
import type { IHighlightInfo } from '../tokens';
import { BoundedCache } from './bounded-cache';
import {
  SEGMENT_CACHE_MAX_CHARS,
  SEGMENT_CACHE_MAX_ENTRIES
} from './constants';
import { highlightInfo } from './listing';
import type { RenderedHosts } from './hosts';
import { RowKeys } from './panel-identity';
import { ISegment, segmentOrNull } from './segments';
import type { IDocumentAdapter, IMarkdownSource } from './sources';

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
 * least recently used entries go first once the count or the total text
 * length is over its bound.
 */
export class SegmentCache {
  private readonly _entries: BoundedCache<number, ISegment>;

  constructor(
    private readonly _hosts: RenderedHosts,
    maxEntries = SEGMENT_CACHE_MAX_ENTRIES,
    maxChars = SEGMENT_CACHE_MAX_CHARS
  ) {
    this._entries = new BoundedCache({
      maxEntries,
      maxCost: maxChars,
      cost: (_, segment) => segment.text.length
    });
  }

  get size(): number {
    return this._entries.size;
  }

  segmentOf(source: IMarkdownSource): ISegment | null {
    const cached = this._entries.get(source.index);
    if (cached?.text === source.text()) {
      return { ...cached, source };
    }
    const segment = segmentOrNull(source, this._hosts);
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
  key: string,
  defaultColor: string
): IRow {
  return {
    key,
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

function rowsOf(
  path: string,
  segment: ISegment,
  keys: readonly string[],
  defaultColor: string
): IRow[] {
  return segment.analysis.highlights.map((highlight, i) =>
    rowOf(path, segment, highlight, keys[i], defaultColor)
  );
}

function needsSegment(source: IMarkdownSource): boolean {
  return mayContainSyntax(source.text());
}

function rowsOfAll(
  path: string,
  found: readonly ISegment[],
  keys: readonly (readonly string[])[],
  defaultColor: string
): IRow[] {
  return found.flatMap((s, i) => rowsOf(path, s, keys[i], defaultColor));
}

export function collect(
  adapter: IDocumentAdapter | null,
  cache: SegmentCache,
  defaultColor: string,
  keys: RowKeys = new RowKeys()
): IPanelData {
  if (!adapter) {
    return EMPTY_DATA;
  }
  const sources = adapter.sources().filter(needsSegment);
  const segments = sources.map(source => cache.segmentOf(source));
  const found = segments.filter((s): s is ISegment => s !== null);
  return {
    adapter,
    rows: rowsOfAll(adapter.path, found, keys.assign(found), defaultColor),
    orphans: found.flatMap(orphansOf),
    skipped: sources.filter((_, i) => segments[i] === null).map(s => s.index)
  };
}
