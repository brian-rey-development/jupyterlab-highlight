// @vitest-environment jsdom
import './polyfill';
import { describe, expect, it, vi } from 'vitest';
import { CaptureStore } from '../captures';
import type { ICapture } from '../selection';
import { fakeAdapter } from './fakes';

function capture(text: string): ICapture {
  return { adapter: fakeAdapter([]), segments: [], text, failure: null };
}

function create(menuOpen = false) {
  const live = vi.fn((): ICapture | null => capture('live'));
  const state = { menuOpen };
  const store = new CaptureStore({ live, isMenuOpen: () => state.menuOpen });
  return { store, live, state };
}

describe('CaptureStore', () => {
  it('prefers the held capture over the live one', () => {
    const { store } = create();
    store.hold(capture('held'));
    expect(store.active()?.text).toBe('held');
    store.release();
    expect(store.active()?.text).toBe('live');
  });

  it('computes the live capture once per tick', async () => {
    const { store, live } = create();
    store.active();
    store.active();
    expect(live).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    store.active();
    expect(live).toHaveBeenCalledTimes(2);
  });

  it.each(['selectionchange', 'pointerdown', 'keydown'])(
    'drops a held capture on %s when no menu is open',
    type => {
      const { store } = create();
      store.hold(capture('held'));
      document.dispatchEvent(new Event(type));
      expect(store.active()?.text).toBe('live');
    }
  );

  it('keeps a held capture while the menu is open', () => {
    const { store, state } = create(true);
    store.hold(capture('held'));
    document.dispatchEvent(new Event('pointerdown'));
    expect(store.active()?.text).toBe('held');
    state.menuOpen = false;
    document.dispatchEvent(new Event('keydown'));
    expect(store.active()?.text).toBe('live');
  });

  it('hands the capture over once with take', () => {
    const { store } = create();
    store.hold(capture('held'));
    expect(store.take()?.text).toBe('held');
    expect(store.take()?.text).toBe('live');
  });
});
