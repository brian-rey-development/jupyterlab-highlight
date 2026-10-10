// @vitest-environment jsdom
import './polyfill';
import { nullTranslator } from '@jupyterlab/translation';
import { CommandRegistry } from '@lumino/commands';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PALETTE } from '../../core';
import { registerCommands, unusableReason } from '../commands';
import { CommandIds } from '../constants';
import { RenderedHosts } from '../hosts';
import { ICapture, textSegment } from '../selection';
import { DEFAULT_SETTINGS } from '../settings';
import { fakeAdapter, fakeSource, IFakeSource } from './fakes';

const hosts = new RenderedHosts(() => undefined);
const trans = nullTranslator.load('jupyterlab_highlight');

function captureOf(
  sources: IFakeSource[],
  options: { readOnly?: boolean } = {}
): ICapture {
  const adapter = fakeAdapter(sources, { isNotebook: true, ...options });
  const segments = sources.map(source => textSegment(source, hosts));
  return { adapter, segments, text: '', failure: null };
}

function setup(capture: ICapture | null, current = capture?.adapter ?? null) {
  const commands = new CommandRegistry();
  registerCommands({
    app: { commands },
    colors: {
      palette: DEFAULT_PALETTE,
      defaultColor: DEFAULT_SETTINGS.defaultColor
    },
    captures: { active: () => capture, take: () => capture },
    actions: { highlight: vi.fn(), remove: vi.fn(), notify: vi.fn() },
    popover: { openMark: vi.fn(), openPending: vi.fn() },
    hosts,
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
