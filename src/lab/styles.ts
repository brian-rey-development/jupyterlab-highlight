import { IDisposable } from '@lumino/disposable';
import { IPaletteEntry, paletteStylesheet } from '../core';
import { UUID } from '@lumino/coreutils';
import { Classes, STYLE_ID_PREFIX } from './constants';

function swatchRules(palette: readonly IPaletteEntry[]): string {
  return palette
    .map(
      e =>
        `.${Classes.swatchPrefix}${e.name} { --jp-hl-swatch: ${e.color}; --jp-hl-swatch-dark: ${e.darkColor}; }`
    )
    .join('\n');
}

/**
 * The one global DOM side effect of the extension: a `<style>` element in
 * `document.head` holding the palette colors as CSS custom properties.
 * Palette values are validated as hex or rgb(a) before they get here.
 */
export class PaletteStyles implements IDisposable {
  private readonly _element: HTMLStyleElement;
  private _disposed = false;

  constructor() {
    this._element = document.createElement('style');
    this._element.id = `${STYLE_ID_PREFIX}${UUID.uuid4()}`;
    document.head.appendChild(this._element);
  }

  get isDisposed(): boolean {
    return this._disposed;
  }

  update(palette: readonly IPaletteEntry[], defaultColor: string): void {
    const css = [
      paletteStylesheet(palette, defaultColor),
      swatchRules(palette)
    ];
    this._element.textContent = css.join('\n');
  }

  dispose(): void {
    if (this._disposed) {
      return;
    }
    this._disposed = true;
    this._element.remove();
  }
}
