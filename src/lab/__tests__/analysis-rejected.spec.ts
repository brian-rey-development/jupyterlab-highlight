import { describe, expect, it, vi } from 'vitest';
import { MAX_ANALYZE_LENGTH } from '../../core';
import { AnalysisCache } from '../analysis';

const counter = vi.hoisted(() => ({ calls: 0 }));
const HOSTILE = vi.hoisted(() => 'THROWS');

vi.mock('../../core', async importOriginal => {
  const original = await importOriginal<typeof import('../../core')>();
  return {
    ...original,
    tryAnalyze: (text: string) => {
      counter.calls += 1;
      if (text.startsWith(HOSTILE)) {
        throw new TypeError('hostile');
      }
      return original.tryAnalyze(text);
    }
  };
});

const dense = (tag: number): string => `${'*'.repeat(5001)}${tag}`;

describe('rejected texts', () => {
  it('analyzes a hostile text once', () => {
    const cache = new AnalysisCache();
    counter.calls = 0;
    expect(cache.get(dense(0))).toBeNull();
    expect(cache.get(dense(0))).toBeNull();
    expect(counter.calls).toBe(1);
  });

  it('forgets the oldest rejection beyond its bound', () => {
    const cache = new AnalysisCache(4, 1000, 2);
    [1, 2, 3].forEach(n => cache.get(dense(n)));
    counter.calls = 0;
    cache.get(dense(3));
    cache.get(dense(1));
    expect(counter.calls).toBe(1);
  });

  it('does not remember sources above the size cap', () => {
    const cache = new AnalysisCache();
    const huge = 'a'.repeat(MAX_ANALYZE_LENGTH + 1);
    counter.calls = 0;
    cache.get(huge);
    cache.get(huge);
    expect(counter.calls).toBe(2);
  });
});

describe('analysis that throws', () => {
  it('returns null, logs once and never retries the text', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cache = new AnalysisCache();
    counter.calls = 0;
    expect(cache.get('THROWS ==x==')).toBeNull();
    expect(cache.get('THROWS ==x==')).toBeNull();
    expect(counter.calls).toBe(1);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(cache.getOrEmpty('THROWS ==x==').highlights).toEqual([]);
    expect(cache.get('==fine==')).not.toBeNull();
    logged.mockRestore();
  });
});
