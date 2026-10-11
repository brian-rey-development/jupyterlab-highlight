import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NoteEditor } from '../note-editor';
import type { SaveResult } from '../note-save';
import { button, pressKey, typeInto } from './panel-helpers';
import { click, mount, trans, unmountAll } from './react-harness';

afterEach(unmountAll);

const LABEL = 'foo, Key idea, cell 2';

async function open(onSave: () => Promise<SaveResult>, initial = 'start') {
  const mounted = mount();
  const handlers = {
    onSave: vi.fn(onSave),
    onSaved: vi.fn(),
    onClose: vi.fn(),
    onFailure: vi.fn()
  };
  await mounted.render(
    createElement(NoteEditor, { trans, label: LABEL, initial, ...handlers })
  );
  const area = mounted.container.querySelector('textarea');
  if (!area) {
    throw new Error('no editor');
  }
  return { mounted, handlers, area, root: mounted.container };
}

function later<T>() {
  let release: (value: T) => void = () => undefined;
  const promise = new Promise<T>(resolve => (release = resolve));
  return { promise, release };
}

describe('NoteEditor names', () => {
  it('names the group, the field and every button after the highlight', async () => {
    const { root, area } = await open(async () => 'saved');
    expect(
      root.querySelector('[role="group"]')?.getAttribute('aria-label')
    ).toBe(`Note editor for ${LABEL}`);
    expect(area.getAttribute('aria-label')).toBe(`Note on ${LABEL}`);
    expect(button(root, `Save the note on ${LABEL}`)).toBeTruthy();
    expect(button(root, `Cancel editing the note on ${LABEL}`)).toBeTruthy();
  });

  it('names the confirm buttons after the highlight too', async () => {
    const { root, area } = await open(async () => 'saved');
    await typeInto(area, 'changed');
    await click(button(root, /^Cancel editing/));
    expect(button(root, `Keep editing the note on ${LABEL}`)).toBeTruthy();
    expect(
      button(root, `Discard changes to the note on ${LABEL}`)
    ).toBeTruthy();
  });
});

describe('NoteEditor saving', () => {
  it('announces Saving... and locks the controls meanwhile', async () => {
    const wait = later<SaveResult>();
    const { root, area } = await open(() => wait.promise);
    await click(button(root, /^Save the note/));
    expect(root.querySelector('[role="status"]')?.textContent).toBe(
      'Saving...'
    );
    expect(area.readOnly).toBe(true);
    expect(button(root, /^Save the note/).disabled).toBe(true);
    wait.release('rejected');
    await vi.waitFor(() =>
      expect(root.querySelector('[role="status"]')?.textContent).toBe('')
    );
  });

  it('refocuses the field after a failed save left focus on the body', async () => {
    const wait = later<SaveResult>();
    const { root, area } = await open(() => wait.promise);
    await click(button(root, /^Save the note/));
    area.blur();
    expect(document.activeElement).toBe(document.body);
    wait.release('rejected');
    await vi.waitFor(() => expect(document.activeElement).toBe(area));
    expect(area.readOnly).toBe(false);
  });

  it('refocuses the field and shows the notice when the document changed', async () => {
    const { root, area } = await open(async () => 'changed');
    await click(button(root, /^Save the note/));
    await vi.waitFor(() =>
      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'document changed'
      )
    );
    expect(document.activeElement).toBe(area);
  });

  it('reports a thrown save and unlocks', async () => {
    const error = new Error('boom');
    const { root, area, handlers } = await open(() => Promise.reject(error));
    await click(button(root, /^Save the note/));
    await vi.waitFor(() =>
      expect(handlers.onFailure).toHaveBeenCalledWith(error)
    );
    expect(area.readOnly).toBe(false);
    expect(handlers.onSaved).not.toHaveBeenCalled();
  });

  it('hands the saved draft over', async () => {
    const { root, area, handlers } = await open(async () => 'saved');
    await typeInto(area, 'new text');
    await click(button(root, /^Save the note/));
    await vi.waitFor(() =>
      expect(handlers.onSaved).toHaveBeenCalledWith('new text')
    );
  });
});

describe('NoteEditor keys', () => {
  it('closes at once on Escape when nothing changed', async () => {
    const { area, handlers } = await open(async () => 'saved');
    await pressKey(area, { key: 'Escape' });
    expect(handlers.onClose).toHaveBeenCalled();
  });

  it('asks before discarding, focuses Keep editing and returns on Escape', async () => {
    const { root, area, handlers } = await open(async () => 'saved');
    await typeInto(area, 'changed');
    await pressKey(area, { key: 'Escape' });
    expect(handlers.onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button(root, /^Keep editing/));
    await pressKey(document.activeElement ?? area, { key: 'Escape' });
    expect(document.activeElement).toBe(area);
  });

  it('does not save with Ctrl+Enter while asking to discard', async () => {
    const { root, area, handlers } = await open(async () => 'saved');
    await typeInto(area, 'changed');
    await click(button(root, /^Cancel editing/));
    await pressKey(area, { key: 'Enter', ctrlKey: true });
    expect(handlers.onSave).not.toHaveBeenCalled();
  });

  it('saves with Ctrl+Enter', async () => {
    const { area, handlers } = await open(async () => 'saved');
    await pressKey(area, { key: 'Enter', ctrlKey: true });
    expect(handlers.onSave).toHaveBeenCalledTimes(1);
  });

  it('leaves Escape to the input method while composing', async () => {
    const { area, handlers } = await open(async () => 'saved');
    await pressKey(area, { key: 'Escape', isComposing: true });
    expect(handlers.onClose).not.toHaveBeenCalled();
  });

  it('discards only through the Discard button', async () => {
    const { root, area, handlers } = await open(async () => 'saved');
    await typeInto(area, 'changed');
    await click(button(root, /^Cancel editing/));
    await click(button(root, /^Discard changes/));
    expect(handlers.onClose).toHaveBeenCalledTimes(1);
  });
});
