import type { ReadonlyPartialJSONObject } from '@lumino/coreutils';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PALETTE } from '../../core';
import { DEFAULT_SETTINGS, readSettings } from '../settings';

function read(composite: ReadonlyPartialJSONObject) {
  return readSettings({ composite });
}

describe('readSettings', () => {
  it('returns the defaults without a setting registry', () => {
    expect(readSettings(null)).toBe(DEFAULT_SETTINGS);
  });

  it('keeps well formed values', () => {
    const settings = read({
      defaultColor: 'green',
      notePrefix: 'n-',
      saveAfterEdit: false,
      confirmRemoveWithNote: false,
      contextMenu: false,
      tooltipDelay: 0
    });
    expect(settings).toMatchObject({
      defaultColor: 'green',
      notePrefix: 'n-',
      saveAfterEdit: false,
      confirmRemoveWithNote: false,
      contextMenu: false,
      tooltipDelay: 0
    });
  });

  it('falls back for every malformed value', () => {
    const settings = read({
      palette: 'nope',
      defaultColor: 42,
      notePrefix: '###',
      saveAfterEdit: 'yes',
      confirmRemoveWithNote: null,
      contextMenu: 1,
      tooltipDelay: -5
    });
    expect(settings).toEqual({
      ...DEFAULT_SETTINGS,
      palette: DEFAULT_PALETTE
    });
  });

  it('rejects out of range delays and unknown default colors', () => {
    const settings = read({ tooltipDelay: 60000, defaultColor: 'mauve' });
    expect(settings.tooltipDelay).toBe(DEFAULT_SETTINGS.tooltipDelay);
    expect(settings.defaultColor).toBe(DEFAULT_PALETTE[0].name);
  });
});
