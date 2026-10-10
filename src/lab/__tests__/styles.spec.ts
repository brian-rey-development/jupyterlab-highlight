import { describe, expect, it } from 'vitest';
import { DEFAULT_PALETTE } from '../../core';
import { STYLE_ID_PREFIX } from '../constants';
import { PaletteStyles } from '../styles';

function styleElements(): HTMLStyleElement[] {
  return Array.from(
    document.head.querySelectorAll<HTMLStyleElement>(
      `style[id^="${STYLE_ID_PREFIX}"]`
    )
  );
}

describe('PaletteStyles', () => {
  it('adds a style element holding the palette and swatch rules', () => {
    const styles = new PaletteStyles();
    styles.update(DEFAULT_PALETTE, DEFAULT_PALETTE[0].name);
    const [element] = styleElements();
    const [first] = DEFAULT_PALETTE;
    expect(element.textContent).toContain(`.jp-hl-swatch-${first.name}`);
    expect(element.textContent).toContain(`--jp-hl-swatch: ${first.color}`);
    styles.dispose();
  });

  it('replaces the rules on every update', () => {
    const styles = new PaletteStyles();
    styles.update(DEFAULT_PALETTE, DEFAULT_PALETTE[0].name);
    styles.update(DEFAULT_PALETTE.slice(0, 1), DEFAULT_PALETTE[0].name);
    const [element] = styleElements();
    const last = DEFAULT_PALETTE[DEFAULT_PALETTE.length - 1];
    expect(element.textContent).not.toContain(`.jp-hl-swatch-${last.name} `);
    styles.dispose();
  });

  it('keeps independent instances apart and removes its element on dispose', () => {
    const one = new PaletteStyles();
    const two = new PaletteStyles();
    expect(styleElements()).toHaveLength(2);
    one.dispose();
    expect(styleElements()).toHaveLength(1);
    one.dispose();
    two.dispose();
    expect(styleElements()).toHaveLength(0);
    expect(two.isDisposed).toBe(true);
  });
});
