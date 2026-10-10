import type { IRenderMimeRegistry } from '@jupyterlab/rendermime';
import { IDisposable } from '@lumino/disposable';
import { Widget } from '@lumino/widgets';
import { Classes, EXTENSION_ID, KEYS, TOOLTIP_GRACE_MS } from './constants';
import { attachFloating } from './floating';
import { floatingLayer } from './floating-layer';
import { firstBox } from './geometry';
import type { RenderedHosts } from './hosts';
import type { IDocumentAdapter } from './sources';
import { Timer } from './timer';
import {
  newRenderer,
  noteFor,
  renderNote,
  WidgetRenderer
} from './tooltip-render';
import { create } from './ui';
import type { ISettingsSource } from './settings';

const TOOLTIP_ID = 'jp-hl-tooltip';
const DESCRIBED_BY = 'aria-describedby';

export interface ITooltipDeps extends ISettingsSource {
  readonly rendermime: Pick<IRenderMimeRegistry, 'createRenderer'>;
  readonly hosts: RenderedHosts;
}

interface IShown {
  readonly mark: HTMLElement;
  readonly renderer: WidgetRenderer;
  readonly floating: IDisposable;
}

/**
 * Read-only preview of a note, shown after a short delay. Leaving the mark
 * starts a grace period so the pointer can reach links inside the preview.
 */
export class NoteTooltip implements IDisposable {
  private readonly _showTimer = new Timer();
  private readonly _hideTimer = new Timer();
  private _generation = 0;
  private _reported = false;
  private _target: HTMLElement | null = null;
  private _shown: IShown | null = null;
  private _disposed = false;

  constructor(private readonly _deps: ITooltipDeps) {
    floatingLayer.changed.connect(this._onLayerChanged, this);
  }

  get isDisposed(): boolean {
    return this._disposed;
  }

  show(adapter: IDocumentAdapter, mark: HTMLElement): void {
    if (floatingLayer.hasEditor) {
      return;
    }
    this._hideTimer.cancel();
    if (this._target === mark) {
      return;
    }
    this.hideNow();
    this._target = mark;
    const generation = this._generation;
    const delay = this._deps.settings().tooltipDelay;
    this._showTimer.start(() => {
      void this._present(adapter, mark, generation);
    }, delay);
  }

  hide(): void {
    if (!this._shown) {
      this.hideNow();
      return;
    }
    this._hideTimer.start(() => this.hideNow(), TOOLTIP_GRACE_MS);
  }

  hideNow(): void {
    this._generation += 1;
    this._target = null;
    this._showTimer.cancel();
    this._hideTimer.cancel();
    this._remove();
  }

  dispose(): void {
    if (!this._disposed) {
      floatingLayer.changed.disconnect(this._onLayerChanged, this);
      this.hideNow();
      this._disposed = true;
    }
  }

  private _onLayerChanged(_: unknown, hasEditor: boolean): void {
    if (hasEditor) {
      this.hideNow();
    }
  }

  private async _present(
    adapter: IDocumentAdapter,
    mark: HTMLElement,
    generation: number
  ): Promise<void> {
    let renderer: WidgetRenderer | null = null;
    try {
      const note = noteFor(adapter, this._deps.hosts, mark);
      renderer = note === '' ? null : newRenderer(this._deps.rendermime);
      const placed =
        renderer &&
        (await this._renderAndPlace(renderer, note, mark, generation));
      renderer = placed ? null : renderer;
    } catch (error) {
      this._report(error);
    }
    renderer?.dispose();
  }

  private _report(error: unknown): void {
    if (!this._reported) {
      this._reported = true;
      console.error(`${EXTENSION_ID}: the note preview failed.`, error);
    }
  }

  private async _renderAndPlace(
    renderer: WidgetRenderer,
    note: string,
    mark: HTMLElement,
    generation: number
  ): Promise<boolean> {
    await renderNote(renderer, note);
    if (generation !== this._generation || !mark.isConnected) {
      return false;
    }
    this._place(mark, renderer);
    return true;
  }

  private _place(mark: HTMLElement, renderer: WidgetRenderer): void {
    const element = create('div', Classes.tooltipRoot, {
      id: TOOLTIP_ID,
      role: 'tooltip'
    });
    const body = create('div', Classes.tooltipBody);
    element.appendChild(body);
    element.addEventListener('pointerenter', () => this._hideTimer.cancel());
    element.addEventListener('pointerleave', () => this.hide());
    document.body.appendChild(element);
    Widget.attach(renderer, body);
    const floating = attachFloating(
      element,
      () => firstBox(mark),
      () => this.hideNow()
    );
    mark.setAttribute(DESCRIBED_BY, TOOLTIP_ID);
    document.addEventListener('keydown', this._onKeyDown, true);
    this._shown = { mark, renderer, floating };
  }

  private _remove(): void {
    const shown = this._shown;
    this._shown = null;
    if (!shown) {
      return;
    }
    document.removeEventListener('keydown', this._onKeyDown, true);
    shown.mark.removeAttribute(DESCRIBED_BY);
    shown.renderer.dispose();
    shown.floating.dispose();
  }

  private readonly _onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === KEYS.escape) {
      this.hideNow();
    }
  };
}
