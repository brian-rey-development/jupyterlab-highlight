import { nullTranslator } from '@jupyterlab/translation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_ANALYZE_LENGTH } from '../../core';
import { HighlightActions } from '../actions';
import { RenderedHosts } from '../hosts';
import { SAVE_TIMEOUT_MS } from '../saving';
import { ICapture } from '../selection';
import { ISegment, textSegment } from '../segments';
import { DEFAULT_SETTINGS } from '../settings';
import { fakeAdapter, fakeSource, IFakeSource } from './fakes';

const mocks = vi.hoisted(() => ({ warning: vi.fn(), error: vi.fn() }));

vi.mock('@jupyterlab/apputils', () => ({
  Notification: { warning: mocks.warning, error: mocks.error },
  showDialog: vi.fn(),
  Dialog: { cancelButton: () => ({}), warnButton: () => ({}) }
}));

vi.mock('@jupyterlab/rendermime', () => ({
  removeMath: (text: string) => ({ text, math: [] })
}));

const trans = nullTranslator.load('jupyterlab_highlight');
const hosts = new RenderedHosts(() => undefined);

function create() {
  const emit = vi.fn();
  const actions = new HighlightActions({
    rendermime: { markdownParser: null },
    trans,
    settings: () => DEFAULT_SETTINGS,
    emit
  });
  return { actions, emit };
}

function selecting(source: IFakeSource, phrase: string): ISegment {
  const start = source.value.indexOf(phrase);
  const range = { start, end: start + phrase.length };
  return { ...textSegment(source, hosts), range, touched: [] };
}

function captureOf(
  adapter: ReturnType<typeof fakeAdapter>,
  segment: ISegment | ISegment[]
): ICapture {
  const segments = Array.isArray(segment) ? segment : [segment];
  return { adapter, segments, text: '', failure: null };
}

let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  mocks.warning.mockReset();
  mocks.error.mockReset();
  logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  logged.mockRestore();
  vi.useRealTimers();
});

describe('edit failures', () => {
  it('reports a throwing document once and resolves false', async () => {
    const source = fakeSource('hello');
    source.apply = () => {
      throw new Error('model disposed');
    };
    const { actions } = create();
    const adapter = fakeAdapter([source]);
    const done = await actions.highlight(
      captureOf(adapter, selecting(source, 'hello')),
      'green'
    );
    expect(done).toBe(false);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(mocks.warning).toHaveBeenCalledWith(
      'The edit could not be applied.',
      expect.anything()
    );
  });

  it('reports a planner overflow as too large', async () => {
    const source = fakeSource('hello');
    const segment = selecting(source, 'hello');
    const overflow: ISegment = {
      ...segment,
      analysis: new Proxy(segment.analysis, {
        get: () => {
          throw new RangeError('Maximum call stack size exceeded');
        }
      })
    };
    const { actions } = create();
    const done = await actions.highlight(
      captureOf(fakeAdapter([source]), overflow),
      'green'
    );
    expect(done).toBe(false);
    expect(mocks.warning).toHaveBeenCalledWith(
      expect.stringContaining('too large'),
      expect.anything()
    );
  });

  it('refuses an edit that would grow past the analysis cap', async () => {
    const filler = 'x'.repeat(MAX_ANALYZE_LENGTH - 8);
    const source = fakeSource(`${filler} hello`);
    const { actions } = create();
    const done = await actions.highlight(
      captureOf(fakeAdapter([source]), selecting(source, 'hello')),
      'green'
    );
    expect(done).toBe(false);
    expect(source.applied).toHaveLength(0);
    expect(mocks.warning).toHaveBeenCalledWith(
      expect.stringContaining('too large'),
      expect.anything()
    );
  });

  it('notifyFailure logs and tells the user', () => {
    const { actions } = create();
    actions.notifyFailure(new Error('x'));
    expect(logged).toHaveBeenCalledTimes(1);
    expect(mocks.warning).toHaveBeenCalledTimes(1);
  });
});

describe('refusal at commit time', () => {
  it('re-checks locks after planning has awaited the parser', async () => {
    const source = fakeSource('hello world');
    let release = (): void => undefined;
    const gate = new Promise<void>(resolve => (release = resolve));
    const actions = new HighlightActions({
      rendermime: {
        markdownParser: {
          render: async text => {
            await gate;
            return text;
          }
        }
      },
      trans,
      settings: () => DEFAULT_SETTINGS,
      emit: vi.fn()
    });
    const pending = actions.highlight(
      captureOf(fakeAdapter([source]), selecting(source, 'hello')),
      'green'
    );
    source.editable = false;
    release();
    expect(await pending).toBe(false);
    expect(source.applied).toHaveLength(0);
    expect(mocks.warning).toHaveBeenCalledWith(
      expect.stringContaining('locked'),
      expect.anything()
    );
  });
});

describe('slow saves', () => {
  it('resolves once the edit is in, without waiting for the save', async () => {
    const source = fakeSource('hello world');
    const adapter = fakeAdapter([source], {
      save: () => new Promise<void>(() => undefined)
    });
    const { actions } = create();
    const done = await actions.highlight(
      captureOf(adapter, selecting(source, 'hello')),
      'green'
    );
    expect(done).toBe(true);
    expect(adapter.saves).toBe(1);
    expect(source.value).toBe('==green:hello== world');
  });

  it('does not hold the queue while a save is pending', async () => {
    const source = fakeSource('hello world');
    let first = true;
    const adapter = fakeAdapter([source], {
      save: () => {
        const stall = first;
        first = false;
        return stall ? new Promise<void>(() => undefined) : Promise.resolve();
      }
    });
    const { actions } = create();
    await actions.highlight(
      captureOf(adapter, selecting(source, 'hello')),
      'green'
    );
    const done = await actions.highlight(
      captureOf(adapter, selecting(source, 'world')),
      'green'
    );
    expect(done).toBe(true);
    expect(source.value).toBe('==green:hello== ==green:world==');
  });

  it('warns once when the server does not answer in time', async () => {
    vi.useFakeTimers();
    const source = fakeSource('hello');
    const adapter = fakeAdapter([source], {
      save: () => new Promise<void>(() => undefined)
    });
    const { actions } = create();
    await actions.highlight(
      captureOf(adapter, selecting(source, 'hello')),
      'green'
    );
    await vi.advanceTimersByTimeAsync(SAVE_TIMEOUT_MS - 1);
    expect(mocks.warning).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.warning).toHaveBeenCalledTimes(1);
    expect(mocks.warning).toHaveBeenCalledWith(
      expect.stringContaining('did not answer in time'),
      expect.anything()
    );
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it('still reports a save that rejects after the timeout, once', async () => {
    vi.useFakeTimers();
    const source = fakeSource('hello');
    let fail = (_: Error): void => undefined;
    const adapter = fakeAdapter([source], {
      save: () => new Promise<void>((_, reject) => (fail = reject))
    });
    const { actions } = create();
    await actions.highlight(
      captureOf(adapter, selecting(source, 'hello')),
      'green'
    );
    await vi.advanceTimersByTimeAsync(SAVE_TIMEOUT_MS);
    fail(new Error('disk full'));
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.error).toHaveBeenCalledTimes(1);
    expect(mocks.error).toHaveBeenCalledWith(
      expect.stringContaining('disk full'),
      expect.anything()
    );
    await vi.advanceTimersByTimeAsync(SAVE_TIMEOUT_MS * 2);
    expect(mocks.warning).toHaveBeenCalledTimes(1);
  });

  it('reports a save that fails at once and stays silent when it succeeds', async () => {
    const source = fakeSource('hello world');
    let fails = true;
    const adapter = fakeAdapter([source], {
      save: () =>
        fails ? Promise.reject(new Error('offline')) : Promise.resolve()
    });
    const { actions } = create();
    const first = await actions.highlight(
      captureOf(adapter, selecting(source, 'hello')),
      'green'
    );
    await vi.waitFor(() => expect(mocks.error).toHaveBeenCalledTimes(1));
    expect(first).toBe(true);
    fails = false;
    await actions.highlight(
      captureOf(adapter, selecting(source, 'world')),
      'green'
    );
    await vi.waitFor(() => expect(adapter.saves).toBe(2));
    expect(mocks.error).toHaveBeenCalledTimes(1);
  });

  it('survives a notification that throws', async () => {
    mocks.error.mockImplementationOnce(() => {
      throw new Error('toast failed');
    });
    const source = fakeSource('hello');
    const adapter = fakeAdapter([source], {
      save: () => Promise.reject(new Error('offline'))
    });
    const { actions } = create();
    await actions.highlight(
      captureOf(adapter, selecting(source, 'hello')),
      'green'
    );
    await vi.waitFor(() => expect(mocks.error).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(logged).toHaveBeenCalled());
  });

  it('does not save notebooks', async () => {
    const cell = fakeSource('hello', 0, true);
    const notebook = fakeAdapter([cell], { isNotebook: true });
    const { actions } = create();
    await actions.highlight(
      captureOf(notebook, selecting(cell, 'hello')),
      'green'
    );
    expect(notebook.saves).toBe(0);
  });
});

describe('multi cell commits', () => {
  it('puts earlier cells back when a later one throws', async () => {
    const first = fakeSource('alpha', 0, true);
    const second = fakeSource('beta', 1, true);
    second.apply = () => {
      throw new Error('cell disposed');
    };
    const adapter = fakeAdapter([first, second], { isNotebook: true });
    const { actions } = create();
    const done = await actions.highlight(
      captureOf(adapter, [
        selecting(first, 'alpha'),
        selecting(second, 'beta')
      ]),
      'green'
    );
    expect(done).toBe(false);
    expect(first.value).toBe('alpha');
    expect(second.value).toBe('beta');
    expect(mocks.warning).toHaveBeenCalledTimes(1);
    expect(mocks.warning).toHaveBeenCalledWith(
      'The edit could not be applied.',
      expect.anything()
    );
  });

  it('leaves three cells untouched when the second fails', async () => {
    const cells = ['alpha', 'beta', 'gamma'].map((t, i) =>
      fakeSource(t, i, true)
    );
    const real = cells[1].apply;
    cells[1].apply = edits => {
      real(edits);
      throw new Error('cell disposed after writing');
    };
    const adapter = fakeAdapter(cells, { isNotebook: true });
    const { actions, emit } = create();
    const done = await actions.highlight(
      captureOf(
        adapter,
        cells.map((c, i) => selecting(c, ['alpha', 'beta', 'gamma'][i]))
      ),
      'green'
    );
    expect(done).toBe(false);
    expect(cells.map(c => c.value)).toEqual(['alpha', 'beta', 'gamma']);
    expect(cells[2].applied).toHaveLength(0);
    expect(emit).not.toHaveBeenCalled();
    expect(mocks.warning).toHaveBeenCalledTimes(1);
  });

  it('writes three cells inside one transaction', async () => {
    const cells = ['alpha', 'beta', 'gamma'].map((t, i) =>
      fakeSource(t, i, true)
    );
    const adapter = fakeAdapter(cells, { isNotebook: true });
    const transact = vi.spyOn(adapter, 'transact');
    const { actions, emit } = create();
    const done = await actions.highlight(
      captureOf(
        adapter,
        cells.map((c, i) => selecting(c, ['alpha', 'beta', 'gamma'][i]))
      ),
      'green'
    );
    expect(done).toBe(true);
    expect(transact).toHaveBeenCalledTimes(1);
    expect(cells.map(c => c.applied.length)).toEqual([1, 1, 1]);
    expect(emit).toHaveBeenCalled();
  });

  it('refuses an edit that does not fit its cell before writing', async () => {
    const first = fakeSource('alpha', 0, true);
    const second = fakeSource('beta', 1, true);
    const segment = selecting(second, 'beta');
    const adapter = fakeAdapter([first, second], { isNotebook: true });
    const { actions } = create();
    const captured = captureOf(adapter, [selecting(first, 'alpha'), segment]);
    Object.defineProperty(segment, 'offset', { value: 1000 });
    const done = await actions.highlight(captured, 'green');
    expect(done).toBe(false);
    expect(first.applied).toHaveLength(0);
    expect(first.value).toBe('alpha');
    expect(second.value).toBe('beta');
    expect(logged).toHaveBeenCalled();
  });

  it('keeps the queue usable after a failed commit', async () => {
    const source = fakeSource('hello world', 0, true);
    const real = source.apply;
    source.apply = () => {
      throw new Error('once');
    };
    const adapter = fakeAdapter([source], { isNotebook: true });
    const { actions } = create();
    const failed = await actions.highlight(
      captureOf(adapter, selecting(source, 'hello')),
      'green'
    );
    source.apply = real;
    const done = await actions.highlight(
      captureOf(adapter, selecting(source, 'hello')),
      'green'
    );
    expect([failed, done]).toEqual([false, true]);
  });

  it('refuses a disposed document as stale', async () => {
    const source = fakeSource('hello');
    const adapter = fakeAdapter([source]);
    const segment = selecting(source, 'hello');
    adapter.dispose();
    const { actions } = create();
    expect(await actions.highlight(captureOf(adapter, segment), 'green')).toBe(
      false
    );
    expect(mocks.warning).toHaveBeenCalledWith(
      expect.stringContaining('changed since'),
      expect.anything()
    );
  });

  it('survives a failure notification that throws', async () => {
    mocks.warning.mockImplementation(() => {
      throw new Error('toast failed');
    });
    const source = fakeSource('hello');
    source.apply = () => {
      throw new Error('boom');
    };
    const { actions } = create();
    const done = await actions.highlight(
      captureOf(fakeAdapter([source]), selecting(source, 'hello')),
      'green'
    );
    expect(done).toBe(false);
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining('reporting a failure failed'),
      expect.anything()
    );
    mocks.warning.mockReset();
  });
});
