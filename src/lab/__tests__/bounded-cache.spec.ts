import { describe, expect, it } from 'vitest';
import { BoundedCache } from '../bounded-cache';

function create(maxEntries: number, maxCost: number) {
  return new BoundedCache<string, string>({
    maxEntries,
    maxCost,
    cost: (_, value) => value.length
  });
}

describe('BoundedCache', () => {
  it('stores and returns values', () => {
    const cache = create(3, 100);
    cache.set('a', 'xx');
    expect(cache.get('a')).toBe('xx');
    expect(cache.get('b')).toBeUndefined();
    expect(cache.has('a')).toBe(true);
    expect(cache.cost).toBe(2);
  });

  it('evicts the least recently used entry beyond the count', () => {
    const cache = create(2, 100);
    cache.set('a', '1');
    cache.set('b', '2');
    cache.get('a');
    cache.set('c', '3');
    expect(cache.has('b')).toBe(false);
    expect(cache.has('a')).toBe(true);
    expect(cache.size).toBe(2);
  });

  it('evicts by total cost but keeps the newest entry', () => {
    const cache = create(10, 5);
    cache.set('a', '123');
    cache.set('b', '456');
    expect(cache.has('a')).toBe(false);
    cache.set('c', '1234567');
    expect(cache.size).toBe(1);
    expect(cache.cost).toBe(7);
  });

  it('replaces a key without double counting its cost', () => {
    const cache = create(3, 100);
    cache.set('a', '123');
    cache.set('a', '1');
    expect(cache.cost).toBe(1);
    cache.delete('a');
    expect(cache.cost).toBe(0);
    cache.set('b', '12');
    cache.clear();
    expect([cache.size, cache.cost]).toEqual([0, 0]);
  });
});
