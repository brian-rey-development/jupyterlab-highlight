// @vitest-environment jsdom
import { nullTranslator } from '@jupyterlab/translation';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PALETTE } from '../../core';
import { PopoverView } from '../popover-view';

function createView(note = 'start') {
  const handlers = {
    save: vi.fn(),
    remove: vi.fn(),
    cancel: vi.fn(),
    pick: vi.fn()
  };
  const view = new PopoverView({
    trans: nullTranslator.load('test'),
    palette: DEFAULT_PALETTE,
    color: 'yellow',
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
});
