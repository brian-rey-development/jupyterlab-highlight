// @vitest-environment jsdom
import './polyfill';
import { describe, expect, it } from 'vitest';
import { MAX_ANALYZE_LENGTH } from '../../core';
import { collect, EMPTY_DATA, SegmentCache } from '../panel-data';
import { RenderedHosts } from '../hosts';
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

describe('collect', () => {
  it('is empty without an adapter', () => {
    expect(collect(null, newCache(), 'yellow')).toBe(EMPTY_DATA);
  });

  it('keys rows by cell and ordinal, keeping the source snapshot', () => {
    const adapter = fakeAdapter(
      [editable('==a== ==b==', 2), editable('==c==', 5)],
      { path: 'nb.ipynb', isNotebook: true }
    );
    const data = collect(adapter, newCache(), 'yellow');
    expect(data.rows.map(row => row.key)).toEqual(['2:0', '2:1', '5:0']);
    expect(data.rows[0].segment.text).toBe('==a== ==b==');
  });

  it('keeps a row key when text above it changes', () => {
    const source = editable('==a== ==b==', 2);
    const adapter = fakeAdapter([source], { isNotebook: true });
    const cache = newCache();
    const before = collect(adapter, cache, 'yellow').rows.map(r => r.key);
    source.value = 'intro\n\n==a== ==b==';
    const after = collect(adapter, cache, 'yellow').rows;
    expect(after.map(r => r.key)).toEqual(before);
    expect(after[1].segment.text).toBe('intro\n\n==a== ==b==');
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

  it('skips a source that cannot be analyzed and counts it', () => {
    const huge = 'a'.repeat(MAX_ANALYZE_LENGTH + 1);
    const adapter = fakeAdapter([editable('==a==', 0), editable(huge, 1)]);
    const data = collect(adapter, newCache(), 'yellow');
    expect(data.rows).toHaveLength(1);
    expect(data.skipped).toBe(1);
  });
});
