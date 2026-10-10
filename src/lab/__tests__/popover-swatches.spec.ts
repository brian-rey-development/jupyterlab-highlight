import { nullTranslator } from '@jupyterlab/translation';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PALETTE } from '../../core';
import { SwatchGroup } from '../popover-swatches';

function setup(initial = 'yellow') {
  const pick = vi.fn();
  const group = new SwatchGroup(
    nullTranslator.load('test'),
    DEFAULT_PALETTE,
    pick
  );
  document.body.append(group.element);
  group.select(initial);
  const radios = Array.from(
    group.element.querySelectorAll<HTMLElement>('[role="radio"]')
  );
  const caption = group.element.querySelector('[aria-live]');
  const key = (name: string): void => {
    radios[0].dispatchEvent(
      new KeyboardEvent('keydown', { key: name, bubbles: true })
    );
  };
  return { group, pick, radios, caption, key };
}

describe('SwatchGroup', () => {
  it('shows the label of the selected color as live text', () => {
    const { group, caption } = setup();
    expect(caption?.getAttribute('aria-live')).toBe('polite');
    expect(caption?.textContent).toBe(DEFAULT_PALETTE[0].label);
    const last = DEFAULT_PALETTE[DEFAULT_PALETTE.length - 1];
    group.select(last.name);
    expect(caption?.textContent).toBe(last.label);
    group.select('missing');
    expect(caption?.textContent).toBe('');
  });

  it('keeps the accessible name on each swatch', () => {
    const { radios } = setup();
    expect(radios.map(r => r.getAttribute('aria-label'))).toEqual(
      DEFAULT_PALETTE.map(entry => entry.label)
    );
  });

  it('jumps to the first and last color with Home and End', () => {
    const { pick, key } = setup(DEFAULT_PALETTE[2].name);
    key('Home');
    expect(pick).toHaveBeenLastCalledWith(DEFAULT_PALETTE[0].name);
    key('End');
    expect(pick).toHaveBeenLastCalledWith(
      DEFAULT_PALETTE[DEFAULT_PALETTE.length - 1].name
    );
  });

  it('moves focus with the choice', () => {
    const { radios, key } = setup();
    key('ArrowRight');
    expect(document.activeElement).toBe(radios[1]);
  });

  it('ignores clicks and keys while disabled', () => {
    const { group, pick, radios, key } = setup();
    group.setDisabled(true);
    radios[1].click();
    key('ArrowRight');
    expect(pick).not.toHaveBeenCalled();
    expect(radios.every(r => r.getAttribute('aria-disabled') === 'true')).toBe(
      true
    );
  });
});
