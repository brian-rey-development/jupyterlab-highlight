import type { TranslationBundle } from '@jupyterlab/translation';
import { COLOR_CLASS_PREFIX, IPaletteEntry } from '../core';
import { Classes, KEYS } from './constants';
import { create } from './ui';
import {
  EDGE_KEYS,
  SWATCH_COLUMN_CLASS,
  SWATCH_LABEL_CLASS
} from './ui-constants';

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

function buildGroup(label: string): HTMLElement {
  return create('div', Classes.popoverSwatches, {
    role: 'radiogroup',
    'aria-label': label
  });
}

function buildCaption(): HTMLElement {
  return create('span', SWATCH_LABEL_CLASS, { 'aria-live': 'polite' });
}

function targetName(
  names: readonly string[],
  current: string,
  key: string
): string | undefined {
  if (key === EDGE_KEYS.home) {
    return names[0];
  }
  if (key === EDGE_KEYS.end) {
    return names[names.length - 1];
  }
  const step = STEP_BY_KEY[key];
  const at = names.indexOf(current);
  return step ? names[(at + step + names.length) % names.length] : undefined;
}

export class SwatchGroup {
  readonly element: HTMLElement;
  private readonly _group: HTMLElement;
  private readonly _caption: HTMLElement;
  private readonly _buttons: ReadonlyMap<string, HTMLButtonElement>;
  private readonly _labels: ReadonlyMap<string, string>;
  private _current = '';
  private _disabled = false;

  constructor(
    trans: TranslationBundle,
    palette: readonly IPaletteEntry[],
    private readonly _onPick: (color: string) => void
  ) {
    this._buttons = new Map(
      palette.map(entry => [entry.name, buildSwatch(entry)] as const)
    );
    this._labels = new Map(palette.map(e => [e.name, e.label] as const));
    this._group = buildGroup(trans.__('Highlight color'));
    this._caption = buildCaption();
    this._buttons.forEach((button, name) =>
      button.addEventListener('click', () => this._pick(name))
    );
    this._group.addEventListener('keydown', event => this._onKeyDown(event));
    this._group.append(...this._buttons.values());
    this.element = create('div', SWATCH_COLUMN_CLASS);
    this.element.append(this._group, this._caption);
  }

  select(color: string): void {
    this._current = color;
    const [first] = this._buttons.keys();
    const stop = this._buttons.has(color) ? color : first;
    this._caption.textContent = this._labels.get(color) ?? '';
    this._buttons.forEach((button, name) => {
      button.setAttribute('aria-checked', String(name === color));
      button.tabIndex = name === stop ? 0 : -1;
    });
  }

  setDisabled(disabled: boolean): void {
    this._disabled = disabled;
    this._buttons.forEach(button =>
      button.setAttribute('aria-disabled', String(disabled))
    );
  }

  private _pick(name: string): void {
    if (!this._disabled) {
      this._onPick(name);
    }
  }

  private _onKeyDown(event: KeyboardEvent): void {
    const names = [...this._buttons.keys()];
    const next = targetName(names, this._current, event.key);
    if (next && !this._disabled) {
      event.preventDefault();
      this._pick(next);
      this._buttons.get(next)?.focus();
    }
  }
}
