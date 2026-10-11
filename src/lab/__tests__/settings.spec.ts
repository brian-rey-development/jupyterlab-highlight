import type { ReadonlyPartialJSONObject } from '@lumino/coreutils';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PALETTE } from '../../core';
import { DEFAULT_SETTINGS, onceDropped, readSettings } from '../settings';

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

describe('note prefix', () => {
  it('accepts the longest prefix whose labels stay valid up to 99999 notes', () => {
    const longest = 'a'.repeat(59);
    expect(read({ notePrefix: longest }).notePrefix).toBe(longest);
  });

  it('rejects a prefix whose tenth label would be too long', () => {
    const tooLong = 'a'.repeat(63);
    expect(read({ notePrefix: tooLong }).notePrefix).toBe(
      DEFAULT_SETTINGS.notePrefix
    );
  });
});

describe('dropped palette entries', () => {
  const good = {
    name: 'ok',
    // eslint-disable-next-line jupyter/no-untranslated-string -- palette fixture data
    label: 'Ok',
    color: '#ffeb3b',
    darkColor: '#665c00'
  };

  it('counts invalid entries and duplicates', () => {
    const onDropped = vi.fn();
    const palette = [good, { name: 'bad', color: 'url(x)' }, good];
    readSettings({ composite: { palette } }, onDropped);
    expect(onDropped).toHaveBeenCalledWith(2);
  });

  it('counts everything when no entry is valid', () => {
    const onDropped = vi.fn();
    readSettings({ composite: { palette: [{}, 5] } }, onDropped);
    expect(onDropped).toHaveBeenCalledWith(2);
  });

  it('reports nothing for a clean or missing palette', () => {
    const onDropped = vi.fn();
    readSettings({ composite: { palette: [good] } }, onDropped);
    readSettings({ composite: {} }, onDropped);
    expect(onDropped).toHaveBeenCalledTimes(2);
    expect(onDropped).toHaveBeenNthCalledWith(1, 0);
  });
});

describe('onceDropped', () => {
  it('reports a count once until it changes or clears', () => {
    const report = vi.fn();
    const watch = onceDropped(report);
    [2, 2, 0, 2, 3].forEach(watch);
    expect(report.mock.calls).toEqual([[2], [2], [3]]);
  });
});
