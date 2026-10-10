import { describe, expect, it, vi } from 'vitest';
import type { Widget } from '@lumino/widgets';
import { DEFAULT_PALETTE } from '../../core';
import { BUILTIN_RANK_LIMIT } from '../constants';
import { HighlightRegistry } from '../registry';
import { textSegment } from '../selection';
import { DEFAULT_SETTINGS } from '../settings';
import { fakeAdapter, fakeSource } from './fakes';

const TEAL = 'Teal';

const CUSTOM = {
  name: 'teal',
  label: TEAL,
  color: '#00aaaa',
  darkColor: '#006666',
  pattern: 'none'
} as const;

function create(adapters = new Map<Widget, ReturnType<typeof fakeAdapter>>()) {
  return new HighlightRegistry({
    adapterOf: widget => adapters.get(widget) ?? null,
    liveCapture: () => null
  });
}

describe('HighlightRegistry palette', () => {
  it('appends runtime colors to the settings palette', () => {
    const registry = create();
    registry.addColor(CUSTOM);
    expect(registry.palette.map(c => c.name)).toEqual([
      ...DEFAULT_PALETTE.map(c => c.name),
      'teal'
    ]);
  });

  it('emits paletteChanged on add and on dispose', () => {
    const registry = create();
    const listener = vi.fn();
    registry.paletteChanged.connect(listener);
    registry.addColor(CUSTOM).dispose();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(registry.palette).toEqual(DEFAULT_PALETTE);
  });

  it('warns and ignores a duplicate name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const registry = create();
    registry.addColor(CUSTOM);
    registry.addColor(CUSTOM).dispose();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(registry.palette.filter(c => c.name === 'teal')).toHaveLength(1);
    warn.mockRestore();
  });

  it('emits only when the palette or default color really changed', () => {
    const registry = create();
    const listener = vi.fn();
    registry.paletteChanged.connect(listener);
    registry.updateSettings({ ...DEFAULT_SETTINGS, tooltipDelay: 10 });
    expect(listener).not.toHaveBeenCalled();
    registry.updateSettings({ ...DEFAULT_SETTINGS, defaultColor: 'green' });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(registry.defaultColor).toBe('green');
  });
});

describe('HighlightRegistry menu actions', () => {
  it('sorts by rank and keeps built in ranks free', () => {
    const registry = create();
    registry.addMenuAction({ command: 'late', rank: 300 });
    const early = registry.addMenuAction({ command: 'early', rank: 5 });
    registry.addMenuAction({ command: 'unranked' });
    expect(registry.menuActions.map(a => a.command)).toEqual([
      'early',
      'unranked',
      'late'
    ]);
    expect(BUILTIN_RANK_LIMIT).toBeLessThanOrEqual(300);
    early.dispose();
    expect(registry.menuActions.map(a => a.command)).toEqual([
      'unranked',
      'late'
    ]);
  });
});

describe('HighlightRegistry documents', () => {
  it('returns no highlights for unknown widgets', () => {
    expect(create().highlightsOf({} as Widget)).toEqual([]);
  });

  it('lists the highlights of a tracked widget', () => {
    const widget = {} as Widget;
    const adapter = fakeAdapter([fakeSource('==x==')]);
    const registry = create(new Map([[widget, adapter]]));
    expect(registry.highlightsOf(widget).map(h => h.text)).toEqual(['x']);
  });

  it('reports the captured selection with the highlights it touches', () => {
    const adapter = fakeAdapter([fakeSource('==x== y')]);
    const segment = { ...textSegment(adapter.sources()[0]), touched: [0] };
    const registry = create();
    registry.setCapture({
      adapter,
      segments: [segment],
      text: 'x',
      failure: null
    });
    expect(registry.currentSelection()).toMatchObject({
      path: 'notes/doc.md',
      text: 'x',
      highlights: [{ text: 'x' }]
    });
    registry.releaseCapture();
    expect(registry.currentSelection()).toBeNull();
  });
});
