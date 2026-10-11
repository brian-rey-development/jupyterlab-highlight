import { nullTranslator } from '@jupyterlab/translation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PALETTE } from '../../core';
import { HighlightActions } from '../actions';
import { NotePopover } from '../popover';
import { ICapture } from '../selection';
import { textSegment } from '../segments';
import { DEFAULT_SETTINGS } from '../settings';
import { NOTED, NOTED_HTML, press, renderedDoc } from './ui-fixtures';

const mocks = vi.hoisted(() => ({
  warning: vi.fn(),
  error: vi.fn(),
  showDialog: vi.fn()
}));

vi.mock('@jupyterlab/apputils', () => ({
  Notification: { warning: mocks.warning, error: mocks.error },
  showDialog: mocks.showDialog,
  Dialog: { cancelButton: () => ({}), warnButton: () => ({}) }
}));

vi.mock('@jupyterlab/rendermime', () => ({
  removeMath: (text: string) => ({ text, math: [] })
}));

const trans = nullTranslator.load('jupyterlab_highlight');
const settings = { ...DEFAULT_SETTINGS, confirmRemoveWithNote: false };
const popovers: NotePopover[] = [];

function setup(text = NOTED, html = NOTED_HTML) {
  const doc = renderedDoc(text, html);
  const actions = new HighlightActions({
    rendermime: { markdownParser: null },
    trans,
    settings: () => settings,
    emit: vi.fn()
  });
  const popover = new NotePopover({
    actions,
    hosts: doc.hosts,
    trans,
    settings: () => settings,
    palette: () => DEFAULT_PALETTE
  });
  popovers.push(popover);
  return { ...doc, actions, popover };
}

function dialog(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.jp-hl-Popover');
}

function field(): HTMLTextAreaElement {
  const found = document.querySelector('textarea');
  if (!found) {
    throw new Error('expected an open editor');
  }
  return found;
}

function type(value: string): void {
  field().value = value;
  field().dispatchEvent(new Event('input'));
}

function click(label: string): void {
  const buttons = Array.from(document.querySelectorAll('button'));
  buttons.find(b => b.textContent === label)?.click();
}

function selecting(doc: ReturnType<typeof setup>, phrase: string): ICapture {
  const start = doc.source.value.indexOf(phrase);
  const range = { start, end: start + phrase.length };
  const base = textSegment(doc.source, doc.hosts);
  const touched = base.analysis.highlights
    .filter(h => h.open.start < range.end && h.close.end > range.start)
    .map(h => h.index);
  const segment = { ...base, range, touched };
  return {
    adapter: doc.adapter,
    segments: [segment],
    text: phrase,
    failure: null
  };
}

beforeEach(() => {
  mocks.warning.mockReset();
  mocks.error.mockReset();
});

afterEach(() => {
  popovers.splice(0).forEach(p => p.dispose());
  document.body.innerHTML = '';
});

describe('NotePopover for a highlight', () => {
  it('shows the note and gives focus back to the mark on Escape', () => {
    const doc = setup();
    const [mark] = doc.marks();
    doc.popover.openMark(doc.adapter, mark);
    expect(field().value).toBe('first');
    press(field(), { key: 'Escape' });
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(mark);
  });

  it('asks before dropping a draft and keeps it on a second Escape', () => {
    const doc = setup();
    doc.popover.openMark(doc.adapter, doc.marks()[0]);
    type('changed');
    press(field(), { key: 'Escape' });
    expect(document.body.textContent).toContain('Discard your changes?');
    press(field(), { key: 'Escape' });
    expect(dialog()).not.toBeNull();
    press(field(), { key: 'Escape' });
    click('Discard');
    expect(dialog()).toBeNull();
    expect(doc.source.value).toBe(NOTED);
  });

  it('ignores Ctrl+Enter while it asks to discard', () => {
    const doc = setup();
    const save = vi.spyOn(doc.actions, 'setNote');
    doc.popover.openMark(doc.adapter, doc.marks()[0]);
    type('changed');
    press(field(), { key: 'Escape' });
    press(field(), { key: 'Enter', ctrlKey: true });
    expect(save).not.toHaveBeenCalled();
  });

  it('saves the note into the source and closes', async () => {
    const doc = setup();
    doc.popover.openMark(doc.adapter, doc.marks()[0]);
    type('second');
    click('Save');
    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(doc.source.value).toContain('[^hl-1]: second');
  });

  it('locks the editor while saving', async () => {
    const doc = setup();
    let release: (done: boolean) => void = () => undefined;
    vi.spyOn(doc.actions, 'setNote').mockReturnValue(
      new Promise<boolean>(resolve => (release = resolve))
    );
    doc.popover.openMark(doc.adapter, doc.marks()[0]);
    type('second');
    click('Save');
    expect(field().readOnly).toBe(true);
    expect(dialog()?.getAttribute('aria-busy')).toBe('true');
    expect(dialog()?.querySelector('[role="status"]')?.textContent).toBe(
      'Saving...'
    );
    release(true);
    await vi.waitFor(() => expect(dialog()).toBeNull());
  });

  it('reports a failed save, keeps the draft and unlocks the editor', async () => {
    const doc = setup();
    vi.spyOn(doc.actions, 'setNote').mockRejectedValue(new Error('boom'));
    const logged = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    doc.popover.openMark(doc.adapter, doc.marks()[0]);
    type('second');
    click('Save');
    await vi.waitFor(() => expect(mocks.warning).toHaveBeenCalled());
    expect(logged).toHaveBeenCalled();
    expect(field().value).toBe('second');
    expect(field().readOnly).toBe(false);
    expect(dialog()?.getAttribute('aria-busy')).toBe('false');
    logged.mockRestore();
  });

  it('saves against the live text when only text below it changed', async () => {
    const doc = setup();
    doc.popover.openMark(doc.adapter, doc.marks()[0]);
    doc.source.value = `${NOTED}\noutro\n`;
    type('second');
    click('Save');
    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(doc.source.value).toContain('[^hl-1]: second');
    expect(mocks.warning).not.toHaveBeenCalled();
  });

  it('keeps the draft and explains when the highlight changed meanwhile', () => {
    const doc = setup();
    const save = vi.spyOn(doc.actions, 'setNote');
    doc.popover.openMark(doc.adapter, doc.marks()[0]);
    doc.source.value = NOTED.replace('==a==', '==b==');
    type('second');
    click('Save');
    const notice = document.querySelector<HTMLElement>('.jp-hl-Popover-notice');
    expect(notice?.hidden).toBe(false);
    expect(notice?.textContent).toContain('Copy your note');
    expect(save).not.toHaveBeenCalled();
    expect(field().value).toBe('second');
    expect(mocks.warning).not.toHaveBeenCalled();
  });

  it('removes the highlight and closes', async () => {
    const doc = setup(
      '==a== plain',
      '<p><mark class="jp-hl" tabindex="0">a</mark> plain</p>'
    );
    doc.popover.openMark(doc.adapter, doc.marks()[0]);
    click('Remove highlight');
    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(doc.source.value).toBe('a plain');
  });

  it('closes and restores focus when its anchor leaves the view', () => {
    const doc = setup();
    const [mark] = doc.marks();
    doc.popover.openMark(doc.adapter, mark);
    mark.blur();
    window.dispatchEvent(new Event('resize'));
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(mark);
  });

  it('restores focus without scrolling when its anchor leaves the view', () => {
    const doc = setup();
    const [mark] = doc.marks();
    const focus = vi.spyOn(mark, 'focus');
    doc.popover.openMark(doc.adapter, mark);
    mark.blur();
    window.dispatchEvent(new Event('resize'));
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('lists the links of the note as real anchors', () => {
    const text = '==a==[^hl-1] plain\n\n[^hl-1]: see [docs](https://a.dev/x)\n';
    const doc = setup(text, NOTED_HTML);
    doc.popover.openMark(doc.adapter, doc.marks()[0]);
    const anchors = document.querySelectorAll<HTMLAnchorElement>(
      '.jp-hl-Popover-links a'
    );
    expect(anchors).toHaveLength(1);
    expect(anchors[0].href).toBe('https://a.dev/x');
    expect(anchors[0].rel).toBe('noopener noreferrer');
  });

  it('shows no link list for a note without links', () => {
    const doc = setup();
    doc.popover.openMark(doc.adapter, doc.marks()[0]);
    const group = document.querySelector<HTMLElement>('.jp-hl-Popover-links');
    expect(group?.hidden).toBe(true);
  });

  it('closes when disposed', () => {
    const doc = setup();
    doc.popover.openMark(doc.adapter, doc.marks()[0]);
    doc.popover.dispose();
    expect(dialog()).toBeNull();
    expect(doc.popover.isDisposed).toBe(true);
  });
});

describe('NotePopover for a selection', () => {
  const PLAIN = 'hello world';
  const PLAIN_HTML = '<p>hello world</p>';

  it('creates the highlight with its note and focuses the new mark', async () => {
    const doc = setup(PLAIN, PLAIN_HTML);
    doc.popover.openPending(selecting(doc, 'hello'));
    type('greeting');
    click('Save');
    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(doc.source.value).toContain('==hello==');
    doc.render(
      '<p><mark class="jp-hl jp-hl-default jp-hl-has-note" tabindex="0">hello</mark> world</p>'
    );
    expect(document.activeElement).toBe(doc.marks()[0]);
  });

  it('opens the existing note when the selection touches one', () => {
    const doc = setup();
    doc.popover.openPending(selecting(doc, 'a'));
    expect(field().value).toBe('first');
    expect(document.querySelectorAll('.jp-hl-Popover')).toHaveLength(1);
  });

  it('refuses a selection that touches several notes', () => {
    const text = '==a==[^hl-1] ==b==[^hl-2]\n\n[^hl-1]: one\n\n[^hl-2]: two\n';
    const html =
      '<p><mark class="jp-hl jp-hl-has-note">a</mark> <mark class="jp-hl jp-hl-has-note">b</mark></p>';
    const doc = setup(text, html);
    const notify = vi.spyOn(doc.actions, 'notify');
    doc.popover.openPending(selecting(doc, 'a'));
    expect(dialog()).not.toBeNull();
    doc.popover.close();
    const both = selecting(doc, 'a');
    const [segment] = both.segments;
    const wide = {
      ...segment,
      range: { start: 0, end: text.indexOf('\n') },
      touched: [0, 1]
    };
    doc.popover.openPending({ ...both, segments: [wide] });
    expect(notify).toHaveBeenCalledWith('conflicting-notes');
  });
});
