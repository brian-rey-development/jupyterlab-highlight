import { afterEach, describe, expect, it, vi } from 'vitest';
import { focusQuietly, focusSoon, isIdle, isProgrammaticFocus } from '../ui';

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

function target(): HTMLButtonElement {
  const button = document.createElement('button');
  document.body.append(button);
  return button;
}

describe('isIdle', () => {
  it('is true on the body and false on a control', () => {
    expect(isIdle()).toBe(true);
    target().focus();
    expect(isIdle()).toBe(false);
  });
});

describe('focusQuietly', () => {
  it('marks the focus as programmatic only while it runs', () => {
    const button = target();
    const seen: boolean[] = [];
    button.addEventListener('focusin', () => seen.push(isProgrammaticFocus()));
    focusQuietly(button);
    expect(seen).toEqual([true]);
    expect(isProgrammaticFocus()).toBe(false);
    button.blur();
    button.focus();
    expect(seen).toEqual([true, false]);
  });

  it('can focus without scrolling', () => {
    const button = target();
    const focus = vi.spyOn(button, 'focus');
    focusQuietly(button, true);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('clears the flag when focusing throws', () => {
    const button = target();
    vi.spyOn(button, 'focus').mockImplementation(() => {
      throw new Error('x');
    });
    expect(() => focusQuietly(button)).toThrow('x');
    expect(isProgrammaticFocus()).toBe(false);
  });
});

describe('focusSoon', () => {
  it('focuses on the next tick, quietly', () => {
    vi.useFakeTimers();
    const button = target();
    const seen: boolean[] = [];
    button.addEventListener('focusin', () => seen.push(isProgrammaticFocus()));
    focusSoon(button);
    expect(document.activeElement).not.toBe(button);
    vi.runAllTimers();
    expect(document.activeElement).toBe(button);
    expect(seen).toEqual([true]);
  });
});
