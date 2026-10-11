import { afterEach, describe, expect, it, vi } from 'vitest';
import { safely } from '../safely';

describe('safely', () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  afterEach(() => quiet.mockClear());

  it('returns the value of a check that works', () => {
    expect(safely(() => 3, 0)).toBe(3);
    expect(quiet).not.toHaveBeenCalled();
  });

  it('returns the fallback and logs a distinct failure once', () => {
    const fail = (): number => {
      throw new Error('first kind');
    };
    expect(safely(fail, -1)).toBe(-1);
    expect(safely(fail, -1)).toBe(-1);
    expect(quiet).toHaveBeenCalledTimes(1);
    expect(
      safely(() => {
        throw new Error('second kind');
      }, 0)
    ).toBe(0);
    expect(quiet).toHaveBeenCalledTimes(2);
  });
});
