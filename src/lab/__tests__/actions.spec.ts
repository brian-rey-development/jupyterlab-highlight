// @vitest-environment jsdom
import './polyfill';
import { nullTranslator } from '@jupyterlab/translation';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HighlightActions } from '../actions';
import { DEFAULT_SETTINGS } from '../settings';
import { ICapture, ISegment, textSegment } from '../selection';
import { fakeAdapter, fakeSource, IFakeSource } from './fakes';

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

function create(settings = DEFAULT_SETTINGS) {
  const emit = vi.fn();
  const actions = new HighlightActions({
    rendermime: { markdownParser: null },
    trans,
    settings: () => settings,
    emit
  });
  return { actions, emit };
}

function selecting(
  source: IFakeSource,
  phrase: string,
  touched: number[] = []
): ISegment {
  const start = source.value.indexOf(phrase);
  const range = { start, end: start + phrase.length };
  return { ...textSegment(source), range, touched };
}

function captureOf(
  adapter: ReturnType<typeof fakeAdapter>,
  segments: ISegment[]
): ICapture {
  return { adapter, segments, text: '', failure: null };
}

beforeEach(() => {
  mocks.warning.mockReset();
  mocks.error.mockReset();
  mocks.showDialog.mockReset();
});

describe('HighlightActions.highlight', () => {
  it('applies the edit, saves a file and reports the change', async () => {
    const source = fakeSource('hello world');
    const adapter = fakeAdapter([source]);
    const { actions, emit } = create();
    const done = await actions.highlight(
      captureOf(adapter, [selecting(source, 'hello')]),
      'green'
    );
    expect(done).toBe(true);
    expect(source.value).toBe('==green:hello== world');
    expect(adapter.saves).toBe(1);
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'added', path: 'notes/doc.md' })
    );
  });

  it('refuses when the source changed after the capture', async () => {
    const source = fakeSource('hello world');
    const segment = selecting(source, 'hello');
    source.value = 'hello there';
    const { actions, emit } = create();
    const done = await actions.highlight(
      captureOf(fakeAdapter([source]), [segment]),
      'green'
    );
    expect(done).toBe(false);
    expect(source.applied).toHaveLength(0);
    expect(emit).not.toHaveBeenCalled();
    expect(mocks.warning).toHaveBeenCalledTimes(1);
  });

  it('applies nothing when a later segment is stale', async () => {
    const first = fakeSource('alpha', 0, true);
    const second = fakeSource('beta', 1, true);
    const segments = [selecting(first, 'alpha'), selecting(second, 'beta')];
    second.value = 'beta changed';
    const { actions } = create();
    const done = await actions.highlight(
      captureOf(fakeAdapter([first, second], { isNotebook: true }), segments),
      'green'
    );
    expect(done).toBe(false);
    expect(first.applied).toHaveLength(0);
  });

  it('refuses a source that is gone', async () => {
    const source = fakeSource('hello');
    const segment = selecting(source, 'hello');
    source.alive = false;
    const { actions } = create();
    expect(
      await actions.highlight(captureOf(fakeAdapter([source]), [segment]), 'x')
    ).toBe(false);
    expect(source.applied).toHaveLength(0);
  });

  it('skips cells without highlightable text when another cell succeeds', async () => {
    const text = fakeSource('alpha', 0, true);
    const code = fakeSource('```\nbeta\n```', 1, true);
    const segments = [selecting(text, 'alpha'), selecting(code, 'beta')];
    const { actions } = create();
    const adapter = fakeAdapter([text, code], { isNotebook: true });
    expect(await actions.highlight(captureOf(adapter, segments), 'green')).toBe(
      true
    );
    expect(text.value).toBe('==green:alpha==');
    expect(code.applied).toHaveLength(0);
  });

  it('reports the problem when every cell is unusable', async () => {
    const code = fakeSource('```\nbeta\n```');
    const { actions } = create();
    const done = await actions.highlight(
      captureOf(fakeAdapter([code]), [selecting(code, 'beta')]),
      'green'
    );
    expect(done).toBe(false);
    expect(mocks.warning).toHaveBeenCalledTimes(1);
  });

  it('keeps the edit and reports an error when saving fails', async () => {
    const source = fakeSource('hello');
    const adapter = fakeAdapter([source], {
      save: () => Promise.reject(new Error('disk full'))
    });
    const { actions } = create();
    const done = await actions.highlight(
      captureOf(adapter, [selecting(source, 'hello')]),
      'green'
    );
    expect(done).toBe(true);
    expect(source.value).toBe('==green:hello==');
    expect(mocks.error).toHaveBeenCalledWith(
      expect.stringContaining('disk full'),
      expect.anything()
    );
  });

  it('does not save notebooks', async () => {
    const source = fakeSource('hello', 0, true);
    const adapter = fakeAdapter([source], { isNotebook: true });
    const { actions } = create();
    await actions.highlight(
      captureOf(adapter, [selecting(source, 'hello')]),
      'green'
    );
    expect(adapter.saves).toBe(0);
  });

  it('refuses read only and disposed documents', async () => {
    const source = fakeSource('hello');
    const segment = selecting(source, 'hello');
    const { actions } = create();
    const readOnly = fakeAdapter([source], { readOnly: true });
    expect(await actions.highlight(captureOf(readOnly, [segment]), 'x')).toBe(
      false
    );
    const disposed = fakeAdapter([source]);
    disposed.dispose();
    expect(await actions.highlight(captureOf(disposed, [segment]), 'x')).toBe(
      false
    );
    expect(source.applied).toHaveLength(0);
    expect(mocks.warning).toHaveBeenCalledTimes(2);
  });
});

describe('HighlightActions.remove', () => {
  it('only plans cells the selection touches', async () => {
    const marked = fakeSource('==one==', 0, true);
    const plain = fakeSource('plain', 1, true);
    const segments = [
      selecting(marked, '==one==', [0]),
      selecting(plain, 'plain')
    ];
    const adapter = fakeAdapter([marked, plain], { isNotebook: true });
    const { actions } = create();
    expect(await actions.remove(captureOf(adapter, segments))).toBe(true);
    expect(marked.value).toBe('one');
    expect(plain.applied).toHaveLength(0);
  });

  it('asks before dropping a note and stops when declined', async () => {
    const source = fakeSource('==x==[^hl-1]\n\n[^hl-1]: note\n');
    mocks.showDialog.mockResolvedValue({ button: { accept: false } });
    const { actions } = create();
    const segment = selecting(source, '==x==', [0]);
    expect(
      await actions.remove(captureOf(fakeAdapter([source]), [segment]))
    ).toBe(false);
    expect(mocks.showDialog).toHaveBeenCalledTimes(1);
    expect(source.applied).toHaveLength(0);
  });

  it('skips the dialog when the setting is off', async () => {
    const { actions } = create({
      ...DEFAULT_SETTINGS,
      confirmRemoveWithNote: false
    });
    expect(await actions.confirmDeleteNote()).toBe(true);
    expect(mocks.showDialog).not.toHaveBeenCalled();
  });
});

describe('HighlightActions note edits', () => {
  it('treats an unchanged note as done without a notification', async () => {
    const source = fakeSource('==x==[^hl-1]\n\n[^hl-1]: same\n');
    const segment = textSegment(source);
    const { actions, emit } = create();
    const done = await actions.setNote(
      fakeAdapter([source]),
      segment,
      0,
      'same'
    );
    expect(done).toBe(true);
    expect(mocks.warning).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
    expect(source.applied).toHaveLength(0);
  });

  it('treats recoloring to the same color as done', async () => {
    const source = fakeSource('==green:x==');
    const { actions } = create();
    const done = await actions.recolor(
      fakeAdapter([source]),
      textSegment(source),
      0,
      'green'
    );
    expect(done).toBe(true);
    expect(mocks.warning).not.toHaveBeenCalled();
  });
});
