import { EMPTY_DATA, collect, IPanelData, SegmentCache } from './panel-data';
import { RowKeys } from './panel-identity';
import type { RenderedHosts } from './hosts';
import type { IDocumentAdapter } from './sources';

interface ISnapshot {
  readonly adapter: IDocumentAdapter | null;
  readonly color: string;
  readonly indices: readonly number[];
  readonly texts: readonly string[];
}

function snapshotOf(
  adapter: IDocumentAdapter | null,
  color: string
): ISnapshot {
  const sources = adapter?.sources() ?? [];
  const indices = sources.map(s => s.index);
  return { adapter, color, indices, texts: sources.map(s => s.text()) };
}

function sameSnapshot(a: ISnapshot | null, b: ISnapshot): boolean {
  return (
    a !== null &&
    a.adapter === b.adapter &&
    a.color === b.color &&
    a.texts.length === b.texts.length &&
    a.texts.every(
      (text, i) => text === b.texts[i] && a.indices[i] === b.indices[i]
    )
  );
}

/**
 * Reads the panel data and hands back the same object while no markdown
 * text, adapter or default color changed, so edits to code cells and
 * outputs never cause an analysis pass.
 */
export class PanelModel {
  private readonly _cache: SegmentCache;
  private readonly _keys = new RowKeys();
  private _snapshot: ISnapshot | null = null;
  private _data: IPanelData = EMPTY_DATA;

  constructor(hosts: RenderedHosts) {
    this._cache = new SegmentCache(hosts);
  }

  get data(): IPanelData {
    return this._data;
  }

  reset(): void {
    this._cache.clear();
    this._keys.reset();
    this._snapshot = null;
    this._data = EMPTY_DATA;
  }

  read(adapter: IDocumentAdapter | null, color: string): IPanelData {
    const next = snapshotOf(adapter, color);
    if (!sameSnapshot(this._snapshot, next)) {
      this._data = collect(adapter, this._cache, color, this._keys);
      this._snapshot = next;
    }
    return this._data;
  }
}
