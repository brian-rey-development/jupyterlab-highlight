import { nullTranslator } from '@jupyterlab/translation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_ANALYZE_LENGTH } from '../../core';
import { HighlightActions } from '../actions';
import { RenderedHosts } from '../hosts';
import { SAVE_TIMEOUT_MS } from '../pipeline';
import { ICapture, ISegment, textSegment } from '../selection';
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
  const actions = new HighlightActions({
    rendermime: { markdownParser: null },
    trans,
    settings: () => DEFAULT_SETTINGS,
    emit: vi.fn()
  });
  return { actions };
}

function selecting(source: IFakeSource, phrase: string): ISegment {
  const start = source.value.indexOf(phrase);
  const range = { start, end: start + phrase.length };
  return { ...textSegment(source, hosts), range, touched: [] };
}

function captureOf(
  adapter: ReturnType<typeof fakeAdapter>,
  segment: ISegment
): ICapture {
  return { adapter, segments: [segment], text: '', failure: null };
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
      expect.stringContaining('no longer available'),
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
    void actions.highlight(
      captureOf(adapter, selecting(source, 'hello')),
      'green'
    );
    await vi.waitFor(() => expect(adapter.saves).toBe(1));
    const done = await actions.highlight(
      captureOf(adapter, selecting(source, 'world')),
      'green'
    );
    expect(done).toBe(true);
    expect(source.value).toBe('==green:hello== ==green:world==');
  });

  it('gives up waiting for a stalled save and says so', async () => {
    vi.useFakeTimers();
    const source = fakeSource('hello');
    const adapter = fakeAdapter([source], {
      save: () => new Promise<void>(() => undefined)
    });
    const { actions } = create();
    const pending = actions.highlight(
      captureOf(adapter, selecting(source, 'hello')),
      'green'
    );
    await vi.advanceTimersByTimeAsync(SAVE_TIMEOUT_MS);
    expect(await pending).toBe(true);
    expect(mocks.error).toHaveBeenCalledWith(
      expect.stringContaining('did not answer'),
      expect.anything()
    );
  });
});
