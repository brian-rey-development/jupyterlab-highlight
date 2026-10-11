import { nullTranslator } from '@jupyterlab/translation';
import { CommandRegistry } from '@lumino/commands';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { analyze, DEFAULT_PALETTE } from '../../core';
import {
  registerCommands,
  registerPanelCommand,
  unusableReason
} from '../commands';
import { CommandIds } from '../constants';
import { RenderedHosts } from '../hosts';
import { ICapture } from '../selection';
import { textSegment } from '../segments';
import { DEFAULT_SETTINGS } from '../settings';
import { fakeAdapter, fakeSource, IFakeSource } from './fakes';

const hosts = new RenderedHosts(() => undefined);
const trans = nullTranslator.load('jupyterlab_highlight');
const notify = vi.fn();
const notifyFailure = vi.fn();
const highlight = vi.fn();
const remove = vi.fn();
const openPending = vi.fn();

beforeEach(() => {
  notify.mockClear();
  notifyFailure.mockClear();
  highlight.mockReset();
  remove.mockReset();
  openPending.mockClear();
});

function captureOf(
  sources: IFakeSource[],
  options: { readOnly?: boolean } = {}
): ICapture {
  const adapter = fakeAdapter(sources, { isNotebook: true, ...options });
  const segments = sources.map(source => textSegment(source, hosts));
  return { adapter, segments, text: '', failure: null };
}

function setup(
  capture: ICapture | null,
  current = capture?.adapter ?? null,
  hostsArg = hosts
) {
  const commands = new CommandRegistry();
  registerCommands({
    app: { commands },
    colors: {
      palette: DEFAULT_PALETTE,
      defaultColor: DEFAULT_SETTINGS.defaultColor
    },
    captures: { active: () => capture, take: () => capture },
    actions: { highlight, remove, notify, notifyFailure },
    popover: { openPending },
    hosts: hostsArg,
    exporter: { copy: vi.fn(), save: vi.fn() },
    documents: { current: () => current },
    trans,
    palette: null
  });
  return commands;
}

describe('unusableReason', () => {
  it('asks for a selection when there is none', () => {
    expect(unusableReason(null)).toBe('no-selection');
  });

  it('refuses read only documents', () => {
    const capture = captureOf([fakeSource('hello', 0, true)], {
      readOnly: true
    });
    expect(unusableReason(capture)).toBe('read-only');
  });

  it('refuses a capture that touches a locked cell', () => {
    const locked = fakeSource('hello', 1, true);
    locked.editable = false;
    const capture = captureOf([fakeSource('alpha', 0, true), locked]);
    expect(unusableReason(capture)).toBe('locked');
  });

  it('accepts editable cells', () => {
    expect(
      unusableReason(captureOf([fakeSource('hello', 0, true)]))
    ).toBeNull();
  });
});

describe('command enablement', () => {
  it('enables highlighting for an editable capture', () => {
    const commands = setup(captureOf([fakeSource('hello', 0, true)]));
    expect(commands.isEnabled(CommandIds.highlight)).toBe(true);
    expect(commands.isEnabled(CommandIds.addNote)).toBe(true);
  });

  it('disables highlighting and notes for a locked cell', () => {
    const locked = fakeSource('hello', 0, true);
    locked.editable = false;
    const commands = setup(captureOf([locked]));
    expect(commands.isEnabled(CommandIds.highlight)).toBe(false);
    expect(commands.isEnabled(CommandIds.addNote)).toBe(false);
    expect(commands.caption(CommandIds.highlight)).toContain('locked');
  });

  it('disables removal in a read only document', () => {
    const source = fakeSource('==x==', 0, true);
    const capture = captureOf([source], { readOnly: true });
    const touched = { ...capture.segments[0], touched: [0] };
    const commands = setup({ ...capture, segments: [touched] });
    expect(commands.isEnabled(CommandIds.remove)).toBe(false);
  });

  it('labels a highlight command with the color label', () => {
    const commands = setup(captureOf([fakeSource('hello', 0, true)]));
    const label = commands.label(CommandIds.highlight, { color: 'green' });
    expect(label).toBe(DEFAULT_PALETTE.find(e => e.name === 'green')?.label);
  });
});

describe('export command enablement', () => {
  it('is disabled without a document', () => {
    const commands = setup(null, null);
    expect(commands.isEnabled(CommandIds.exportFile)).toBe(false);
  });

  it('is disabled for a document without highlights', () => {
    const adapter = fakeAdapter([fakeSource('plain')]);
    const commands = setup(null, adapter);
    expect(commands.isEnabled(CommandIds.exportClipboard)).toBe(false);
    expect(commands.isEnabled(CommandIds.exportFile)).toBe(false);
  });

  it('is enabled once the document has a highlight', () => {
    const adapter = fakeAdapter([fakeSource('==x==')]);
    const commands = setup(null, adapter);
    expect(commands.isEnabled(CommandIds.exportClipboard)).toBe(true);
    expect(commands.isEnabled(CommandIds.exportFile)).toBe(true);
  });
});

describe('palette label', () => {
  it('reads Highlight Selection without a color', () => {
    const commands = setup(null);
    expect(commands.label(CommandIds.highlight)).toBe('Highlight Selection');
  });
});

describe('export command caption', () => {
  it('explains why a document without highlights cannot be exported', () => {
    const commands = setup(null, fakeAdapter([fakeSource('plain')]));
    expect(commands.caption(CommandIds.exportFile)).toBe(
      'This document has no highlights yet.'
    );
  });

  it('describes the command once there are highlights', () => {
    const commands = setup(null, fakeAdapter([fakeSource('==x==')]));
    expect(commands.caption(CommandIds.exportClipboard)).not.toContain(
      'no highlights'
    );
  });
});

describe('add note routing', () => {
  const text = '==a==[^hl-1] ==b==[^hl-2]\n\n[^hl-1]: one\n\n[^hl-2]: two\n';

  function touching(touched: number[], host: HTMLElement | null = null) {
    const source = { ...fakeSource(text, 0, true), host: () => host };
    const base = textSegment(source, hosts);
    const segment = { ...base, range: { start: 0, end: 1 }, touched };
    const adapter = fakeAdapter([source], { isNotebook: true });
    return { adapter, segments: [segment], text: '', failure: null };
  }

  it('leaves conflicting notes to the popover routing', () => {
    const capture = touching([0, 1]);
    const commands = setup(capture);
    void commands.execute(CommandIds.addNote);
    expect(openPending).toHaveBeenCalledWith(capture);
  });

  it('reports a capture failure without opening the popover', () => {
    const failed = { ...touching([]), failure: 'stale' as const };
    void setup(failed).execute(CommandIds.addNote);
    expect(notify).toHaveBeenCalledWith('stale');
    expect(openPending).not.toHaveBeenCalled();
  });

  it('reports a missing selection', () => {
    void setup(null).execute(CommandIds.addNote);
    expect(notify).toHaveBeenCalledWith('no-selection');
  });

  it('hands the single touched mark to the popover even when text is selected', () => {
    const host = document.createElement('div');
    host.className = 'jp-RenderedMarkdown';
    host.innerHTML =
      '<mark class="jp-hl">a</mark> <mark class="jp-hl">b</mark>';
    const own = new RenderedHosts(() => undefined);
    own.record(host, text, analyze(text));
    const capture = touching([1], host);
    const commands = setup(capture, capture.adapter, own);
    expect(commands.label(CommandIds.addNote)).toBe('Edit Note');
    void commands.execute(CommandIds.addNote);
    expect(openPending).toHaveBeenCalledWith(capture);
  });

  it('starts a new note when nothing is touched', () => {
    const commands = setup(touching([]));
    expect(commands.label(CommandIds.addNote)).toBe('Add Note');
    void commands.execute(CommandIds.addNote);
    expect(openPending).toHaveBeenCalledTimes(1);
  });
});

describe('failing actions', () => {
  it('reports a rejected highlight instead of leaving it unhandled', async () => {
    highlight.mockRejectedValue(new Error('boom'));
    const commands = setup(captureOf([fakeSource('hello', 0, true)]));
    await commands.execute(CommandIds.highlight, { color: 'green' });
    expect(notifyFailure).toHaveBeenCalledTimes(1);
  });

  it('reports a rejected removal too', async () => {
    remove.mockRejectedValue(new Error('boom'));
    const source = fakeSource('==x==', 0, true);
    const capture = captureOf([source]);
    const touched = { ...capture.segments[0], touched: [0] };
    const commands = setup({ ...capture, segments: [touched] });
    await commands.execute(CommandIds.remove);
    expect(notifyFailure).toHaveBeenCalledTimes(1);
  });
});

describe('hostile state', () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  afterAll(() => quiet.mockRestore());

  function throwing(): ICapture {
    throw new Error('hostile cell');
  }

  function failing(current: () => ICapture | null) {
    const commands = new CommandRegistry();
    registerCommands({
      app: { commands },
      colors: { palette: DEFAULT_PALETTE, defaultColor: 'yellow' },
      captures: { active: current, take: current },
      actions: { highlight, remove, notify, notifyFailure },
      popover: { openPending },
      hosts,
      exporter: { copy: vi.fn(), save: vi.fn() },
      documents: { current: () => fakeAdapter([fakeSource('==x==')]) },
      trans,
      palette: null
    });
    return commands;
  }

  it('never throws from enablement, visibility, labels or captions', () => {
    const commands = failing(throwing);
    [CommandIds.highlight, CommandIds.addNote, CommandIds.remove].forEach(
      id => {
        expect(commands.isEnabled(id)).toBe(false);
        expect(commands.isVisible(id)).toBe(false);
        expect(() => commands.label(id)).not.toThrow();
        expect(() => commands.caption(id)).not.toThrow();
      }
    );
    expect(commands.label(CommandIds.addNote)).toBe('Add Note');
    expect(quiet).toHaveBeenCalledTimes(1);
  });

  it('disables export when the document cannot be read', () => {
    const adapter = fakeAdapter([fakeSource('==x==')]);
    adapter.sources = () => {
      throw new Error('disposed');
    };
    const commands = setup(null, adapter);
    expect(commands.isEnabled(CommandIds.exportFile)).toBe(false);
  });

  it('reports a throwing add note execution as a failure', async () => {
    await failing(throwing).execute(CommandIds.addNote);
    expect(notifyFailure).toHaveBeenCalledTimes(1);
  });
});

describe('panel command', () => {
  it('only shows the panel, so it is never toggled', async () => {
    const commands = new CommandRegistry();
    const activateById = vi.fn();
    const panel = { id: 'jp-hl-panel' };
    registerPanelCommand({
      app: { commands, shell: { activateById } },
      trans,
      panel,
      palette: null
    });
    expect(commands.isToggled(CommandIds.togglePanel)).toBe(false);
    await commands.execute(CommandIds.togglePanel);
    expect(activateById).toHaveBeenCalledWith('jp-hl-panel');
  });
});
