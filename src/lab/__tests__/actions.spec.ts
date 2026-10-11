import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import { nullTranslator } from '@jupyterlab/translation';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HighlightActions } from '../actions';
import { RenderedHosts } from '../hosts';
import { DEFAULT_SETTINGS } from '../settings';
import { ICapture } from '../selection';
import { ISegment, textSegment } from '../segments';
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

const hosts = new RenderedHosts(() => undefined);

function create(
  settings = DEFAULT_SETTINGS,
  markdownParser: IRenderMime.IMarkdownParser | null = null
) {
  const emit = vi.fn();
  const actions = new HighlightActions({
    rendermime: { markdownParser },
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
  return { ...textSegment(source, hosts), range, touched };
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
    const segment = textSegment(source, hosts);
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
      textSegment(source, hosts),
      0,
      'green'
    );
    expect(done).toBe(true);
    expect(mocks.warning).not.toHaveBeenCalled();
  });
});

function gatedParser() {
  let release: () => void = () => undefined;
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  const parser: IRenderMime.IMarkdownParser = {
    render: async markdown => {
      await gate;
      return markdown;
    }
  };
  return { parser, release };
}

describe('HighlightActions overlapping runs', () => {
  it('refuses the second action planned on the same snapshot', async () => {
    const source = fakeSource('hello world');
    const adapter = fakeAdapter([source]);
    const { parser, release } = gatedParser();
    const { actions } = create(DEFAULT_SETTINGS, parser);
    const first = actions.highlight(
      captureOf(adapter, [selecting(source, 'hello')]),
      'green'
    );
    const second = actions.highlight(
      captureOf(adapter, [selecting(source, 'world')]),
      'pink'
    );
    release();
    expect([await first, await second]).toEqual([true, false]);
    expect(source.value).toBe('==green:hello== world');
    expect(mocks.warning).toHaveBeenCalledTimes(1);
  });

  it('refuses when the text changes while the parser is working', async () => {
    const source = fakeSource('hello world');
    const { parser, release } = gatedParser();
    const { actions, emit } = create(DEFAULT_SETTINGS, parser);
    const pending = actions.highlight(
      captureOf(fakeAdapter([source]), [selecting(source, 'hello')]),
      'green'
    );
    source.value = 'hello there';
    release();
    expect(await pending).toBe(false);
    expect(source.applied).toHaveLength(0);
    expect(emit).not.toHaveBeenCalled();
  });
});

describe('HighlightActions render check', () => {
  it('refuses a change the parser renders differently', async () => {
    const source = fakeSource('hello world');
    let calls = 0;
    const parser: IRenderMime.IMarkdownParser = {
      render: async () => `render ${(calls += 1)}`
    };
    const { actions } = create(DEFAULT_SETTINGS, parser);
    const done = await actions.highlight(
      captureOf(fakeAdapter([source]), [selecting(source, 'hello')]),
      'green'
    );
    expect(done).toBe(false);
    expect(source.applied).toHaveLength(0);
    expect(mocks.warning).toHaveBeenCalledWith(
      expect.stringContaining('render differently'),
      expect.anything()
    );
  });

  it('deletes an orphan note although its text no longer renders', async () => {
    const source = fakeSource('==a==\n\n[^hl-8]: lost\n');
    let calls = 0;
    const parser: IRenderMime.IMarkdownParser = {
      render: async () => `render ${(calls += 1)}`
    };
    const { actions } = create(DEFAULT_SETTINGS, parser);
    const adapter = fakeAdapter([source]);
    const segment = textSegment(source, hosts);
    expect(await actions.deleteDefinition(adapter, segment, 'hl-8')).toBe(true);
    expect(source.value).toBe('==a==\n');
    expect(calls).toBe(0);
  });

  it('reports a parser failure as its own problem', async () => {
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const source = fakeSource('hello world');
    const parser: IRenderMime.IMarkdownParser = {
      render: () => Promise.reject(new Error('boom'))
    };
    const { actions } = create(DEFAULT_SETTINGS, parser);
    const done = await actions.highlight(
      captureOf(fakeAdapter([source]), [selecting(source, 'hello')]),
      'green'
    );
    expect(done).toBe(false);
    expect(error).toHaveBeenCalledTimes(1);
    expect(mocks.warning).toHaveBeenCalledWith(
      expect.stringContaining('renderer failed'),
      expect.anything()
    );
    error.mockRestore();
  });
});

describe('HighlightActions multi cell highlight', () => {
  it('takes the cells that change when another is already that color', async () => {
    const fresh = fakeSource('alpha', 0, true);
    const done = fakeSource('==green:beta==', 1, true);
    const segments = [selecting(fresh, 'alpha'), selecting(done, 'beta', [0])];
    const adapter = fakeAdapter([fresh, done], { isNotebook: true });
    const { actions } = create();
    expect(await actions.highlight(captureOf(adapter, segments), 'green')).toBe(
      true
    );
    expect(fresh.value).toBe('==green:alpha==');
    expect(done.applied).toHaveLength(0);
  });

  it('reports unchanged when every cell already has the color', async () => {
    const done = fakeSource('==green:beta==', 0, true);
    const adapter = fakeAdapter([done], { isNotebook: true });
    const { actions } = create();
    const capture = captureOf(adapter, [selecting(done, 'beta', [0])]);
    expect(await actions.highlight(capture, 'green')).toBe(false);
    expect(mocks.warning).toHaveBeenCalledWith(
      expect.stringContaining('already has this color'),
      expect.anything()
    );
  });
});

describe('HighlightActions locked cells', () => {
  it('never rewrites a cell that is not editable', async () => {
    const locked = fakeSource('hello', 0, true);
    locked.editable = false;
    const adapter = fakeAdapter([locked], { isNotebook: true });
    const { actions } = create();
    const capture = captureOf(adapter, [selecting(locked, 'hello')]);
    expect(await actions.highlight(capture, 'green')).toBe(false);
    expect(locked.applied).toHaveLength(0);
    expect(mocks.warning).toHaveBeenCalledWith(
      expect.stringContaining('locked'),
      expect.anything()
    );
  });
});

describe('HighlightActions notes', () => {
  it('makes a plain highlight from an empty note without complaining', async () => {
    const source = fakeSource('hello world');
    const { actions } = create();
    const segment = textSegment(source, hosts);
    const range = { start: 0, end: 5 };
    const adapter = fakeAdapter([source]);
    expect(
      await actions.highlightWithNote(adapter, segment, range, 'green', '')
    ).toBe(true);
    expect(source.value).toBe('==green:hello== world');
    expect(mocks.warning).not.toHaveBeenCalled();
  });

  it('recolors and sets the note in one step', async () => {
    const source = fakeSource('==x==');
    const { actions } = create();
    const done = await actions.recolorWithNote(
      fakeAdapter([source]),
      textSegment(source, hosts),
      0,
      'green',
      'why'
    );
    expect(done).toBe(true);
    expect(source.value).toContain('==green:x==');
    expect(source.value).toContain('why');
    expect(source.applied).toHaveLength(1);
  });

  it('asks with Cancel as the default button', async () => {
    mocks.showDialog.mockResolvedValue({ button: { accept: true } });
    const { actions } = create();
    expect(await actions.confirmDeleteNote()).toBe(true);
    expect(mocks.showDialog).toHaveBeenCalledWith(
      expect.objectContaining({ defaultButton: 0 })
    );
  });
});

describe('change events', () => {
  const quiet = { ...DEFAULT_SETTINGS, confirmRemoveWithNote: false };

  function touching(source: IFakeSource, index: number): ISegment {
    return { ...textSegment(source, hosts), touched: [index] };
  }

  it('reports a new highlight with its explicit color', async () => {
    const source = fakeSource('hello world');
    const { actions, emit } = create();
    await actions.highlight(
      captureOf(fakeAdapter([source]), [selecting(source, 'hello')]),
      'green'
    );
    expect(emit.mock.calls).toEqual([
      [
        {
          kind: 'added',
          path: 'notes/doc.md',
          text: 'hello',
          color: 'green',
          note: null
        }
      ]
    ]);
  });

  it('resolves the default color of an unprefixed highlight', async () => {
    const source = fakeSource('hello world');
    const { actions, emit } = create();
    await actions.highlight(
      captureOf(fakeAdapter([source]), [selecting(source, 'hello')]),
      DEFAULT_SETTINGS.defaultColor
    );
    expect(source.value).toBe('==hello== world');
    expect(emit).toHaveBeenCalledWith({
      kind: 'added',
      path: 'notes/doc.md',
      text: 'hello',
      color: DEFAULT_SETTINGS.defaultColor,
      note: null
    });
  });

  it('reports the note as markdown, not as a footnote identifier', async () => {
    const source = fakeSource('==hello== world');
    const { actions, emit } = create();
    await actions.setNote(
      fakeAdapter([source]),
      touching(source, 0),
      0,
      'a **bold** note'
    );
    expect(emit.mock.calls).toEqual([
      [
        {
          kind: 'note-set',
          path: 'notes/doc.md',
          text: 'hello',
          color: DEFAULT_SETTINGS.defaultColor,
          note: 'a **bold** note'
        }
      ]
    ]);
  });

  it('reports a removed highlight without its note', async () => {
    const source = fakeSource('==blue:hello==[^hl-1]\n\n[^hl-1]: kept\n');
    const { actions, emit } = create(quiet);
    await actions.removeAt(fakeAdapter([source]), touching(source, 0), 0);
    expect(emit.mock.calls).toEqual([
      [
        {
          kind: 'removed',
          path: 'notes/doc.md',
          text: 'hello',
          color: 'blue',
          note: null
        }
      ]
    ]);
  });

  it('reports a note removal with the highlight color and no note', async () => {
    const source = fakeSource('==blue:hello==[^hl-1]\n\n[^hl-1]: kept\n');
    const { actions, emit } = create(quiet);
    await actions.setNote(fakeAdapter([source]), touching(source, 0), 0, '');
    expect(source.value).toBe('==blue:hello==\n');
    expect(emit).toHaveBeenCalledWith({
      kind: 'note-removed',
      path: 'notes/doc.md',
      text: 'hello',
      color: 'blue',
      note: null
    });
  });

  it('reports a recolor together with the note it keeps', async () => {
    const source = fakeSource('==blue:hello==[^hl-1]\n\n[^hl-1]: kept\n');
    const { actions, emit } = create();
    await actions.recolor(
      fakeAdapter([source]),
      touching(source, 0),
      0,
      'green'
    );
    expect(emit).toHaveBeenCalledWith({
      kind: 'recolored',
      path: 'notes/doc.md',
      text: 'hello',
      color: 'green',
      note: 'kept'
    });
  });

  it('keeps the edit applied when a listener throws', async () => {
    const source = fakeSource('hello world');
    const { actions, emit } = create();
    emit.mockImplementation(() => {
      throw new Error('listener');
    });
    const quietLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    const done = await actions.highlight(
      captureOf(fakeAdapter([source]), [selecting(source, 'hello')]),
      'green'
    );
    quietLog.mockRestore();
    expect(done).toBe(true);
    expect(source.value).toBe('==green:hello== world');
  });
});

describe('confirmation wording', () => {
  beforeEach(() =>
    mocks.showDialog.mockResolvedValue({ button: { accept: true } })
  );

  function bodyOfLastDialog(): string {
    return mocks.showDialog.mock.calls[0][0].body;
  }

  it('promises no undo for a file, which the viewer cannot do', async () => {
    const { actions } = create();
    await actions.confirmDeleteNote(fakeAdapter([fakeSource('x')]));
    expect(bodyOfLastDialog()).toBe('The note will be deleted.');
  });

  it('promises no undo when the document is unknown', async () => {
    const { actions } = create();
    await actions.confirmDeleteNote();
    expect(bodyOfLastDialog()).not.toContain('undo');
  });

  it('keeps the undo hint for notebooks', async () => {
    const { actions } = create();
    const notebook = fakeAdapter([fakeSource('x', 0, true)], {
      isNotebook: true
    });
    await actions.confirmDeleteNote(notebook);
    expect(bodyOfLastDialog()).toContain('You can undo this');
  });

  it('words the removal of a noted highlight per document type', async () => {
    const source = fakeSource('==a==[^hl-1]\n\n[^hl-1]: n\n');
    const { actions } = create();
    await actions.removeAt(fakeAdapter([source]), touchingAt(source), 0);
    expect(bodyOfLastDialog()).toBe(
      'The note attached to this highlight will be deleted too.'
    );
  });

  function touchingAt(source: IFakeSource): ISegment {
    return { ...textSegment(source, hosts), touched: [0] };
  }
});
