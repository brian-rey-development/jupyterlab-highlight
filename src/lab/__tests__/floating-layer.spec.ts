import { describe, expect, it, vi } from 'vitest';
import { floatingLayer } from '../floating-layer';

describe('floatingLayer', () => {
  it('counts open editors and announces the changes', () => {
    const seen = vi.fn();
    const listener = (_: unknown, open: boolean): void => seen(open);
    floatingLayer.changed.connect(listener);
    const first = floatingLayer.enterEditor();
    const second = floatingLayer.enterEditor();
    first.dispose();
    expect(floatingLayer.hasEditor).toBe(true);
    second.dispose();
    expect(floatingLayer.hasEditor).toBe(false);
    expect(seen.mock.calls.map(([open]) => open)).toEqual([
      true,
      true,
      true,
      false
    ]);
    floatingLayer.changed.disconnect(listener);
  });
});
