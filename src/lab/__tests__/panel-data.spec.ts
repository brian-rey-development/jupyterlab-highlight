import { describe, expect, it } from 'vitest';
import { MAX_ANALYZE_LENGTH } from '../../core';
import { collect, EMPTY_DATA, SegmentCache } from '../panel-data';
import { RenderedHosts } from '../hosts';
import { RowKeys } from '../panel-identity';
import { fakeAdapter, fakeSource, IFakeSource } from './fakes';

function newCache(): SegmentCache {
  return new SegmentCache(new RenderedHosts(() => undefined));
}

function editable(initial: string, index = 0): IFakeSource {
  return fakeSource(initial, index, true);
}

describe('SegmentCache', () => {
  it('reuses the analysis while the text is unchanged', () => {
    const cache = newCache();
    const source = editable('==a==');
    const first = cache.segmentOf(source);
    expect(cache.segmentOf(source)?.analysis).toBe(first?.analysis);
  });

  it('analyzes again when the text changes', () => {
    const cache = newCache();
    const source = editable('==a==');
    const first = cache.segmentOf(source);
    source.value = '==a== ==b==';
    const second = cache.segmentOf(source);
    expect(second?.analysis).not.toBe(first?.analysis);
    expect(second?.analysis.highlights).toHaveLength(2);
  });

  it('returns null for a source too large to analyze', () => {
    const huge = 'a'.repeat(MAX_ANALYZE_LENGTH + 1);
    expect(newCache().segmentOf(editable(huge))).toBeNull();
  });
});

describe('SegmentCache bounds', () => {
  const hosts = new RenderedHosts(() => undefined);

  it('evicts the oldest entries past the count bound', () => {
    const cache = new SegmentCache(hosts, 2);
    [0, 1, 2].forEach(i => cache.segmentOf(editable(`==${i}==`, i)));
    expect(cache.size).toBe(2);
  });

  it('evicts by total text length', () => {
    const cache = new SegmentCache(hosts, 10, 12);
    cache.segmentOf(editable('==aaaaa==', 0));
    cache.segmentOf(editable('==bbbbb==', 1));
    expect(cache.size).toBe(1);
  });

  it('keeps recently used entries', () => {
    const cache = new SegmentCache(hosts, 2);
    const first = editable('==a==', 0);
    const before = cache.segmentOf(first);
    cache.segmentOf(editable('==b==', 1));
    cache.segmentOf(first);
    cache.segmentOf(editable('==c==', 2));
    expect(cache.segmentOf(first)?.analysis).toBe(before?.analysis);
    expect(cache.size).toBe(2);
  });
});

describe('collect', () => {
  it('is empty without an adapter', () => {
    expect(collect(null, newCache(), 'yellow')).toBe(EMPTY_DATA);
  });

  it('gives every row its own key and keeps the source snapshot', () => {
    const adapter = fakeAdapter(
      [editable('==a== ==b==', 2), editable('==c==', 5)],
      { path: 'nb.ipynb', isNotebook: true }
    );
    const data = collect(adapter, newCache(), 'yellow');
    expect(new Set(data.rows.map(row => row.key)).size).toBe(3);
    expect(data.rows.map(row => row.info.sourceIndex)).toEqual([2, 2, 5]);
    expect(data.rows[0].segment.text).toBe('==a== ==b==');
  });

  it('keeps a row key when highlights change above it', () => {
    const source = editable('==a== ==b==', 2);
    const adapter = fakeAdapter([source], { isNotebook: true });
    const cache = newCache();
    const keys = new RowKeys();
    const before = collect(adapter, cache, 'yellow', keys).rows.map(r => r.key);
    source.value = '==new== ==a== ==b==';
    const after = collect(adapter, cache, 'yellow', keys).rows;
    expect(after.slice(1).map(r => r.key)).toEqual(before);
    expect(after[2].info.index).toBe(2);
    expect(after[2].segment.text).toBe('==new== ==a== ==b==');
  });

  it('reads orphans from the same analysis as the highlights', () => {
    const source = '==a==[^hl-1]\n\n[^hl-1]: kept\n\n[^hl-9]: lost\n';
    const data = collect(
      fakeAdapter([fakeSource(source)]),
      newCache(),
      'yellow'
    );
    expect(data.rows).toHaveLength(1);
    expect(data.orphans.map(o => o.identifier)).toEqual(['hl-9']);
    expect(data.orphans[0].segment).toBe(data.rows[0].segment);
  });

  it('skips a source that cannot be analyzed and reports its index', () => {
    const huge = `==${'a'.repeat(MAX_ANALYZE_LENGTH)}==`;
    const adapter = fakeAdapter([editable('==a==', 0), editable(huge, 4)]);
    const data = collect(adapter, newCache(), 'yellow');
    expect(data.rows).toHaveLength(1);
    expect(data.skipped).toEqual([4]);
  });

  it('does not build segments for sources without any syntax', () => {
    const plain = 'a'.repeat(MAX_ANALYZE_LENGTH + 1);
    const cache = newCache();
    const adapter = fakeAdapter([editable('==a==', 0), editable(plain, 1)]);
    const data = collect(adapter, cache, 'yellow');
    expect(data.skipped).toEqual([]);
    expect(cache.size).toBe(1);
  });
});
