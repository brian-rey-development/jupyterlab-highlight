import { describe, expect, it } from 'vitest';
import { MAX_ANALYZE_LENGTH } from '../../core';
import { AnalysisCache, analysisFor, tryAnalysisFor } from '../analysis';

describe('AnalysisCache', () => {
  it('returns the same analysis for the same text', () => {
    const cache = new AnalysisCache();
    expect(cache.get('==a==')).toBe(cache.get('==a=='));
    expect(cache.size).toBe(1);
  });

  it('evicts the least recently used entry beyond its capacity', () => {
    const cache = new AnalysisCache(2);
    const first = cache.get('==a==');
    cache.get('==b==');
    cache.get('==a==');
    cache.get('==c==');
    expect(cache.size).toBe(2);
    expect(cache.get('==a==')).toBe(first);
    expect(cache.get('==b==')).not.toBeNull();
    expect(cache.size).toBe(2);
  });

  it('bounds the total source length too', () => {
    const cache = new AnalysisCache(10, 12);
    cache.get('==aaaa==');
    cache.get('==bbbb==');
    expect(cache.size).toBe(1);
  });

  it('does not keep sources above the analysis cap', () => {
    const cache = new AnalysisCache();
    expect(cache.get('a'.repeat(MAX_ANALYZE_LENGTH + 1))).toBeNull();
    expect(cache.size).toBe(0);
  });
});

describe('shared analysis', () => {
  it('has no highlights for a source that is too large', () => {
    const huge = 'a'.repeat(MAX_ANALYZE_LENGTH + 1);
    expect(tryAnalysisFor(huge)).toBeNull();
    expect(analysisFor(huge).highlights).toEqual([]);
  });

  it('shares analyses between callers', () => {
    expect(analysisFor('==shared==')).toBe(tryAnalysisFor('==shared=='));
  });
});

describe('large notebooks', () => {
  it('does not thrash on many syntax bearing cells', () => {
    const cache = new AnalysisCache();
    const cells = Array.from({ length: 100 }, (_, i) => `==cell ${i}==`);
    const first = cells.map(text => cache.get(text));
    cells.forEach((text, i) => expect(cache.get(text)).toBe(first[i]));
  });
});
