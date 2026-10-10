/* eslint-disable jupyter/require-disposable-ownership, jupyter/require-disposable-transfer -- timers are disposed in afterEach */
import { DisposableSet } from '@lumino/disposable';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runLater, Timer } from '../timer';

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

  it('does nothing after cancel', () => {
    fakeClock();
    const task = vi.fn();
    const timer = newTimer();
    timer.start(task, 100);
    timer.cancel();
    vi.advanceTimersByTime(200);
    expect(task).not.toHaveBeenCalled();
    expect(timer.isDisposed).toBe(false);
  });

  it('does nothing after dispose', () => {
    fakeClock();
    const task = vi.fn();
    const timer = newTimer();
    timer.start(task, 100);
    timer.dispose();
    vi.advanceTimersByTime(200);
    expect(task).not.toHaveBeenCalled();
    expect(timer.isDisposed).toBe(true);
  });

  it('runLater fires once and cleans up after itself', () => {
    fakeClock();
    const task = vi.fn();
    runLater(task, 50);
    vi.advanceTimersByTime(50);
    vi.advanceTimersByTime(500);
    expect(task).toHaveBeenCalledTimes(1);
  });
});
