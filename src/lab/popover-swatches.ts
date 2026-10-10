import type { TranslationBundle } from '@jupyterlab/translation';
import { COLOR_CLASS_PREFIX, IPaletteEntry } from '../core';
import { Classes, KEYS } from './constants';
import { create } from './ui';

const STEP_BY_KEY: Readonly<Record<string, number>> = {
  [KEYS.arrowRight]: 1,
  [KEYS.arrowDown]: 1,
  [KEYS.arrowLeft]: -1,
  [KEYS.arrowUp]: -1
};
const SAMPLE_TEXT = 'Aa';

function buildSwatch(entry: IPaletteEntry): HTMLButtonElement {
  const swatch = create('button', Classes.popoverSwatch, {
    type: 'button',
    role: 'radio',
    'aria-label': entry.label,
    title: entry.label
  });
  const sample = create(
    'span',
    `${Classes.mark} ${COLOR_CLASS_PREFIX}${entry.name}`,
    { 'aria-hidden': 'true' }
  );
  sample.textContent = SAMPLE_TEXT;
  swatch.appendChild(sample);
  return swatch;
}

function neighbour(
  names: readonly string[],
  current: string,
  step: number
): string | undefined {
  const at = names.indexOf(current);
  return names[(at + step + names.length) % names.length];
}

export class SwatchGroup {
  readonly element: HTMLElement;
  private readonly _buttons: ReadonlyMap<string, HTMLButtonElement>;
  private _current = '';

  constructor(
    trans: TranslationBundle,
    palette: readonly IPaletteEntry[],
    private readonly _onPick: (color: string) => void
  ) {
    this._buttons = new Map(
      palette.map(entry => [entry.name, buildSwatch(entry)] as const)
    );
    this.element = create('div', Classes.popoverSwatches, {
      role: 'radiogroup',
      'aria-label': trans.__('Highlight color')
    });
    this._buttons.forEach((button, name) =>
      button.addEventListener('click', () => _onPick(name))
    );
    this.element.addEventListener('keydown', event => this._onKeyDown(event));
    this.element.append(...this._buttons.values());
  }

  select(color: string): void {
    this._current = color;
    const [first] = this._buttons.keys();
    const stop = this._buttons.has(color) ? color : first;
    this._buttons.forEach((button, name) => {
      button.setAttribute('aria-checked', String(name === color));
      button.tabIndex = name === stop ? 0 : -1;
    });
  }

  private _onKeyDown(event: KeyboardEvent): void {
    const step = STEP_BY_KEY[event.key];
    const names = [...this._buttons.keys()];
    const next = step ? neighbour(names, this._current, step) : undefined;
    if (next) {
      event.preventDefault();
      this._onPick(next);
      this._buttons.get(next)?.focus();
    }
  }
}
