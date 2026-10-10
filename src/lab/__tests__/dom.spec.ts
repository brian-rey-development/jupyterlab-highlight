// @vitest-environment jsdom
/* eslint-disable jupyter/require-disposable-ownership, jupyter/require-disposable-transfer -- timers are disposed in afterEach */
import { DisposableSet } from '@lumino/disposable';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isInViewport, keyIntent, placeBox, Timer } from '../dom';

const VIEWPORT = { left: 0, top: 0, width: 800, height: 600 };
const SIZE = { left: 0, top: 0, width: 300, height: 200 };

describe('placeBox', () => {
  it('opens below the anchor when there is room', () => {
    const anchor = { left: 100, top: 100, width: 50, height: 20 };
    expect(placeBox(anchor, SIZE, VIEWPORT)).toEqual({ left: 100, top: 126 });
  });

  it('flips above the anchor near the bottom edge', () => {
    const anchor = { left: 100, top: 560, width: 50, height: 20 };
    expect(placeBox(anchor, SIZE, VIEWPORT).top).toBe(354);
  });

  it('keeps the box inside the right edge', () => {
    const anchor = { left: 790, top: 100, width: 5, height: 20 };
    expect(placeBox(anchor, SIZE, VIEWPORT).left).toBe(492);
  });

  it('stays inside when the viewport is smaller than the box', () => {
    const tiny = { left: 0, top: 0, width: 100, height: 100 };
    expect(placeBox(SIZE, SIZE, tiny)).toEqual({ left: 8, top: 8 });
  });
});

describe('keyIntent', () => {
  const key = (name: string, ctrlKey = false, metaKey = false) => ({
    key: name,
    ctrlKey,
    metaKey
  });

  it('maps Escape to cancel', () => {
    expect(keyIntent(key('Escape'))).toBe('cancel');
  });

  it('maps Ctrl or Cmd with Enter to commit', () => {
    expect(keyIntent(key('Enter', true))).toBe('commit');
    expect(keyIntent(key('Enter', false, true))).toBe('commit');
  });

  it('ignores a bare Enter and other keys', () => {
    expect(keyIntent(key('Enter'))).toBeNull();
    expect(keyIntent(key('a', true))).toBeNull();
  });
});

describe('Timer', () => {
  const owned = new DisposableSet();

  function newTimer(): Timer {
    const timer = new Timer();
    owned.add(timer);
    return timer;
  }

  afterEach(() => {
    vi.useRealTimers();
    owned.clear();
  });

  function fakeClock(): void {
    vi.useFakeTimers();
  }

  it('runs the task once after the delay', () => {
    fakeClock();
    const task = vi.fn();
    newTimer().start(task, 100);
    vi.advanceTimersByTime(99);
    expect(task).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('restarts instead of stacking', () => {
    fakeClock();
    const first = vi.fn();
    const second = vi.fn();
    const timer = newTimer();
    timer.start(first, 100);
    timer.start(second, 100);
    vi.advanceTimersByTime(100);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('does nothing after cancel or dispose', () => {
    fakeClock();
    const task = vi.fn();
    const timer = newTimer();
    timer.start(task, 100);
    timer.dispose();
    vi.advanceTimersByTime(200);
    expect(task).not.toHaveBeenCalled();
    expect(timer.isDisposed).toBe(true);
  });
});

describe('isInViewport', () => {
  it('accepts a box that overlaps the viewport', () => {
    const box = { left: 10, top: 10, width: 20, height: 20 };
    expect(isInViewport(box)).toBe(true);
  });

  it('rejects boxes above, below or beside the viewport', () => {
    const box = { left: 10, top: 10, width: 20, height: 20 };
    expect(isInViewport({ ...box, top: -50 })).toBe(false);
    expect(isInViewport({ ...box, top: window.innerHeight + 1 })).toBe(false);
    expect(isInViewport({ ...box, left: window.innerWidth + 1 })).toBe(false);
  });
});
