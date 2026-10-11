import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PALETTE } from '../../core';
import { HighlightRegistry } from '../registry';
import { DEFAULT_SETTINGS } from '../settings';

const TEAL = 'Teal';

const CUSTOM = {
  name: 'teal',
  label: TEAL,
  color: '#00aaaa',
  darkColor: '#006666',
  pattern: 'none'
} as const;

function create() {
  return new HighlightRegistry();
}

function silenceWarnings() {
  return vi.spyOn(console, 'warn').mockImplementation(() => undefined);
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
    expect(listener.mock.calls).toEqual([
      [registry, [...DEFAULT_PALETTE, CUSTOM]],
      [registry, DEFAULT_PALETTE]
    ]);
    expect(registry.palette).toEqual(DEFAULT_PALETTE);
  });

  it('warns and ignores a duplicate name', () => {
    const warn = silenceWarnings();
    const registry = create();
    registry.addColor(CUSTOM);
    registry.addColor(CUSTOM).dispose();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(registry.palette.filter(c => c.name === 'teal')).toHaveLength(1);
    warn.mockRestore();
  });

  it('warns and ignores a color that fails validation', () => {
    const warn = silenceWarnings();
    const registry = create();
    registry.addColor({ ...CUSTOM, name: 'Bad Name' }).dispose();
    registry.addColor({ ...CUSTOM, color: 'url(x)' });
    expect(warn).toHaveBeenCalledTimes(2);
    expect(registry.palette).toEqual(DEFAULT_PALETTE);
    warn.mockRestore();
  });

  it('lets a stale handle leave a re-added color alone', () => {
    const registry = create();
    const first = registry.addColor(CUSTOM);
    first.dispose();
    registry.addColor(CUSTOM);
    first.dispose();
    expect(registry.palette.map(c => c.name)).toContain('teal');
  });

  it('hides a runtime color once the settings define its name', () => {
    const warn = silenceWarnings();
    const registry = create();
    registry.addColor(CUSTOM);
    const palette = [...DEFAULT_PALETTE, { ...CUSTOM, color: '#111111' }];
    registry.updateSettings({ ...DEFAULT_SETTINGS, palette });
    expect(warn).toHaveBeenCalledTimes(1);
    const teal = registry.palette.filter(c => c.name === 'teal');
    expect(teal).toEqual([{ ...CUSTOM, color: '#111111' }]);
    registry.updateSettings(DEFAULT_SETTINGS);
    expect(registry.palette.find(c => c.name === 'teal')?.color).toBe(
      '#00aaaa'
    );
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
  it('treats ranks below 100 as 100 and keeps registration order on ties', () => {
    const registry = create();
    registry.addMenuAction({ command: 'late', rank: 300 });
    registry.addMenuAction({ command: 'unranked' });
    const early = registry.addMenuAction({ command: 'early', rank: 5 });
    expect(registry.menuActions.map(a => a.command)).toEqual([
      'unranked',
      'early',
      'late'
    ]);
    early.dispose();
    expect(registry.menuActions.map(a => a.command)).toEqual([
      'unranked',
      'late'
    ]);
  });

  it('removes only the addition a handle belongs to', () => {
    const registry = create();
    const action = { command: 'same' };
    const first = registry.addMenuAction(action);
    registry.addMenuAction(action);
    first.dispose();
    first.dispose();
    expect(registry.menuActions).toEqual([action]);
  });
});

describe('HighlightRegistry after dispose', () => {
  it('makes disposers idempotent and silent', () => {
    const registry = create();
    const listener = vi.fn();
    const action = registry.addMenuAction({ command: 'x' });
    const color = registry.addColor(CUSTOM);
    registry.stateChanged.connect(listener);
    registry.dispose();
    action.dispose();
    action.dispose();
    color.dispose();
    expect(listener).not.toHaveBeenCalled();
    expect(registry.menuActions).toEqual([]);
  });

  it('rejects colors and actions added afterwards', () => {
    const warn = silenceWarnings();
    const registry = create();
    registry.dispose();
    registry.addColor(CUSTOM).dispose();
    registry.addMenuAction({ command: 'late' }).dispose();
    expect(registry.palette).toEqual(DEFAULT_PALETTE);
    expect(registry.menuActions).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('removes an action disposed twice only once while alive', () => {
    const registry = create();
    const listener = vi.fn();
    const handle = registry.addMenuAction({ command: 'x' });
    registry.stateChanged.connect(listener);
    handle.dispose();
    handle.dispose();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('HighlightRegistry shadow warnings', () => {
  it('warns about a shadowed name once, not on every settings change', () => {
    const warn = silenceWarnings();
    const registry = create();
    registry.addColor(CUSTOM);
    const palette = [...DEFAULT_PALETTE, { ...CUSTOM, color: '#111111' }];
    registry.updateSettings({ ...DEFAULT_SETTINGS, palette });
    registry.updateSettings({ ...DEFAULT_SETTINGS, palette, tooltipDelay: 20 });
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('HighlightRegistry changes', () => {
  it('hands the exact change to listeners', () => {
    const registry = create();
    const listener = vi.fn();
    registry.changed.connect(listener);
    const change = {
      kind: 'recolored',
      path: 'a.md',
      text: 'x',
      color: 'green',
      note: null
    } as const;
    registry.emit(change);
    expect(listener.mock.calls).toEqual([[registry, change]]);
  });
});
