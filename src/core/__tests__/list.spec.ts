import { appendAll } from '../list';

const BEYOND_SPREAD_LIMIT = 300_000;

describe('appendAll', () => {
  it('appends in order', () => {
    const target = [1];
    appendAll(target, [2, 3]);
    expect(target).toEqual([1, 2, 3]);
  });

  it('handles more items than a spread call can take', () => {
    const items = Array.from({ length: BEYOND_SPREAD_LIMIT }, (_, i) => i);
    const target: number[] = [];
    expect(() => target.push(...items)).toThrow(RangeError);
    appendAll(target, items);
    expect(target).toHaveLength(BEYOND_SPREAD_LIMIT);
  });
});
