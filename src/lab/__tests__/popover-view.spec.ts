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

  it('removes itself and stops its timers when disposed', () => {
    vi.useFakeTimers();
    const { view } = createView();
    view.pulse();
    view.dispose();
    expect(document.body.contains(view.root)).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(view.root.classList.contains('jp-hl-attention')).toBe(true);
    expect(view.isDisposed).toBe(true);
  });

  it('ignores Ctrl Enter while it asks to discard', () => {
    const { view, handlers } = createView();
    view.askDiscard(vi.fn());
    const event = press(view, { key: 'Enter', metaKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(handlers.save).not.toHaveBeenCalled();
    view.keepEditing();
    press(view, { key: 'Enter', metaKey: true });
    expect(handlers.save).toHaveBeenCalledTimes(1);
  });

  it('locks the note and the colors while busy so typing is not lost', () => {
    const { view, handlers } = createView();
    const field = view.root.querySelector('textarea');
    const radios = Array.from(
      view.root.querySelectorAll<HTMLElement>('[role="radio"]')
    );
    view.setBusy(true);
    expect(field?.readOnly).toBe(true);
    expect(view.root.getAttribute('aria-busy')).toBe('true');
    expect(radios.every(r => r.getAttribute('aria-disabled') === 'true')).toBe(
      true
    );
    radios[1].click();
    expect(handlers.pick).not.toHaveBeenCalled();
    view.setBusy(false);
    expect(field?.readOnly).toBe(false);
    expect(view.root.getAttribute('aria-busy')).toBe('false');
    radios[1].click();
    expect(handlers.pick).toHaveBeenCalledTimes(1);
  });

  it('keeps the alert on the question and groups the discard buttons', () => {
    const { view } = createView();
    const box = view.root.querySelector('.jp-hl-Popover-confirm');
    expect(box?.getAttribute('role')).toBeNull();
    expect(box?.querySelector('[role="alert"]')?.tagName).toBe('SPAN');
    const group = box?.querySelector('[role="group"]');
    expect(group?.getAttribute('aria-label')).toBe('Discard your changes?');
    expect(group?.querySelectorAll('button')).toHaveLength(2);
  });

  it('shows the changed notice until the draft is edited', () => {
    const { view } = createView();
    const notice = view.root.querySelector<HTMLElement>(
      '.jp-hl-Popover-notice'
    );
    expect(notice?.hidden).toBe(true);
    view.showChanged();
    expect(notice?.hidden).toBe(false);
    view.root.querySelector('textarea')?.dispatchEvent(new Event('input'));
    expect(notice?.hidden).toBe(true);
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

describe('PopoverView saving feedback', () => {
  it('announces Saving... while busy and clears it afterwards', () => {
    const { view } = createView();
    const status = view.root.querySelector('[role="status"]');
    expect(status?.textContent).toBe('');
    view.setBusy(true);
    expect(status?.textContent).toBe('Saving...');
    view.setBusy(false);
    expect(status?.textContent).toBe('');
  });

  it('disables the confirm buttons while busy', () => {
    const { view } = createView();
    view.setBusy(true);
    const confirm = view.root.querySelectorAll<HTMLButtonElement>(
      '.jp-hl-Popover-confirm button'
    );
    expect(Array.from(confirm).every(b => b.disabled)).toBe(true);
  });
});

describe('PopoverView links', () => {
  it('lists the links of the opened note', () => {
    const { view } = createView('see [x](https://a.dev) and <b>text</b>');
    const group = view.root.querySelector<HTMLElement>('.jp-hl-Popover-links');
    expect(group?.hidden).toBe(false);
    expect(group?.getAttribute('aria-label')).toBe('Links in this note');
    expect(group?.querySelectorAll('a')).toHaveLength(1);
  });

  it('hides the group for a note without links', () => {
    const { view } = createView('plain');
    const group = view.root.querySelector<HTMLElement>('.jp-hl-Popover-links');
    expect(group?.hidden).toBe(true);
  });
});

describe('PopoverView keys', () => {
  it('ignores Escape while an input method is composing', () => {
    const { view, handlers } = createView();
    press(view, { key: 'Escape', isComposing: true });
    expect(handlers.cancel).not.toHaveBeenCalled();
  });
});
