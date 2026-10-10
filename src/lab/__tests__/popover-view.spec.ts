// @vitest-environment jsdom
import { nullTranslator } from '@jupyterlab/translation';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PALETTE } from '../../core';
import { PopoverView } from '../popover-view';

function createView(note = 'start', color = 'yellow') {
  const handlers = {
    save: vi.fn(),
    remove: vi.fn(),
    cancel: vi.fn(),
    pick: vi.fn()
  };
  const view = new PopoverView({
    trans: nullTranslator.load('test'),
    palette: DEFAULT_PALETTE,
    color,
    note,
    canRemove: true,
    handlers
  });
  document.body.appendChild(view.root);
  return { view, handlers };
}

function press(view: PopoverView, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init
  });
  view.root.querySelector('textarea')?.dispatchEvent(event);
  return event;
}

function typeInto(view: PopoverView, value: string): void {
  const field = view.root.querySelector('textarea');
  if (field) {
    field.value = value;
  }
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('PopoverView', () => {
  it('is clean until the note or the color differs from the opened state', () => {
    const { view } = createView();
    expect(view.isDirty).toBe(false);
    typeInto(view, 'changed');
    expect(view.isDirty).toBe(true);
    typeInto(view, 'start');
    view.setColor('green');
    expect(view.isDirty).toBe(true);
    view.setColor('yellow');
    expect(view.isDirty).toBe(false);
  });

  it('exposes the colors as a radio group with one checked option', () => {
    const { view } = createView();
    const group = view.root.querySelector('[role="radiogroup"]');
    const radios = Array.from(view.root.querySelectorAll('[role="radio"]'));
    expect(group?.getAttribute('aria-label')).toBe('Highlight color');
    expect(radios).toHaveLength(DEFAULT_PALETTE.length);
    const checked = radios.filter(
      r => r.getAttribute('aria-checked') === 'true'
    );
    expect(checked.map(r => r.getAttribute('aria-label'))).toEqual([
      'Key idea'
    ]);
  });

  it('moves the choice with arrow keys and wraps around', () => {
    const { view, handlers } = createView();
    const group = view.root.querySelector('[role="radiogroup"]');
    group?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
    );
    expect(handlers.pick).toHaveBeenCalledWith('purple');
  });

  it('turns Escape into cancel and Ctrl Enter into save', () => {
    const { view, handlers } = createView();
    expect(press(view, { key: 'Escape' }).defaultPrevented).toBe(true);
    press(view, { key: 'Enter', ctrlKey: true });
    expect(handlers.cancel).toHaveBeenCalledTimes(1);
    expect(handlers.save).toHaveBeenCalledTimes(1);
  });

  it('asks before discarding and goes back to editing on request', () => {
    const { view } = createView();
    const discard = vi.fn();
    view.askDiscard(discard);
    expect(view.isAskingDiscard).toBe(true);
    view.keepEditing();
    expect(view.isAskingDiscard).toBe(false);
    expect(discard).not.toHaveBeenCalled();
  });

  it('disables the actions while busy', () => {
    const { view } = createView();
    view.setBusy(true);
    const buttons = Array.from(
      view.root.querySelectorAll<HTMLButtonElement>(
        '.jp-hl-Popover-actions button'
      )
    );
    expect(buttons).toHaveLength(3);
    expect(buttons.every(b => b.disabled)).toBe(true);
    view.setBusy(false);
    expect(buttons.some(b => b.disabled)).toBe(false);
  });

  it('hides the discard banner when the note is edited or a color is picked', () => {
    const { view } = createView();
    view.askDiscard(vi.fn());
    typeInto(view, 'more');
    view.root.querySelector('textarea')?.dispatchEvent(new Event('input'));
    expect(view.isAskingDiscard).toBe(false);
    view.askDiscard(vi.fn());
    view.setColor('green');
    expect(view.isAskingDiscard).toBe(false);
  });

  it('refuses to ask, cancel or discard while a save is in flight', () => {
    const { view, handlers } = createView();
    view.askDiscard(vi.fn());
    view.setBusy(true);
    const confirm = Array.from(
      view.root.querySelectorAll<HTMLButtonElement>(
        '.jp-hl-Popover-confirm button'
      )
    );
    expect(confirm.every(b => b.disabled)).toBe(true);
    press(view, { key: 'Escape' });
    expect(handlers.cancel).not.toHaveBeenCalled();
    expect(view.isBusy).toBe(true);
    view.keepEditing();
    view.askDiscard(vi.fn());
    expect(view.isAskingDiscard).toBe(false);
  });

  it('pulses without taking focus and refocuses only on attention', () => {
    vi.useFakeTimers();
    const { view } = createView();
    const other = document.createElement('button');
    document.body.append(other);
    other.focus();
    view.pulse();
    vi.advanceTimersByTime(10);
    expect(view.root.classList.contains('jp-hl-attention')).toBe(true);
    expect(document.activeElement).toBe(other);
    view.attention();
    vi.advanceTimersByTime(10);
    expect(document.activeElement).toBe(view.root.querySelector('textarea'));
  });

  it('reports disposal from its own flag', () => {
    const { view } = createView();
    expect(view.isDisposed).toBe(false);
    view.dispose();
    expect(view.isDisposed).toBe(true);
  });

  it('keeps one swatch tabbable when no color matches', () => {
    const { view } = createView('start', 'missing');
    const stops = Array.from(
      view.root.querySelectorAll<HTMLElement>('[role="radio"]')
    ).filter(radio => radio.tabIndex === 0);
    expect(stops).toHaveLength(1);
    expect(stops[0].getAttribute('aria-label')).toBe('Key idea');
  });
});
