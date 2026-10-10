import { IRenderMimeRegistry, MimeModel } from '@jupyterlab/rendermime';
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import { IDisposable } from '@lumino/disposable';
import { Widget } from '@lumino/widgets';
import { Classes, KEYS, MARKDOWN_MIME, TOOLTIP_GRACE_MS } from './constants';
import { attachFloating } from './floating';
import { floatingLayer } from './floating-layer';
import { firstBox } from './geometry';
import { noteOf } from './listing';
import { markTarget } from './marks';
import type { RenderedHosts } from './renderer';
import type { IDocumentAdapter } from './sources';
import { Timer } from './timer';
import { create } from './ui';
import type { ISettingsSource } from './ui-deps';

const TOOLTIP_ID = 'jp-hl-tooltip';
const DESCRIBED_BY = 'aria-describedby';

export interface ITooltipDeps extends ISettingsSource {
  readonly rendermime: IRenderMimeRegistry;
  readonly hosts: RenderedHosts;
}

type WidgetRenderer = IRenderMime.IRenderer & Widget;

interface IShown {
  readonly mark: HTMLElement;
  readonly renderer: WidgetRenderer;
  readonly floating: IDisposable;
}

function isWidgetRenderer(
  renderer: IRenderMime.IRenderer
): renderer is WidgetRenderer {
  return renderer instanceof Widget;
}

async function renderNote(
  renderer: IRenderMime.IRenderer,
  note: string
): Promise<boolean> {
  const model = new MimeModel({
    data: { [MARKDOWN_MIME]: note },
    trusted: false
  });
  try {
    await renderer.renderModel(model);
    return true;
  } catch {
    return false;
  }
}

/**
 * Read-only preview of a note, shown after a short delay. Leaving the mark
 * starts a grace period so the pointer can reach links inside the preview.
 */
export class NoteTooltip implements IDisposable {
  private readonly _showTimer = new Timer();
  private readonly _hideTimer = new Timer();
  private _generation = 0;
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
    this._showTimer.start(
      () => void this._present(adapter, mark, generation),
      delay
    );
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

  private _noteFor(adapter: IDocumentAdapter, mark: HTMLElement): string {
    const target = markTarget(adapter, this._deps.hosts, mark);
    const state = target && this._deps.hosts.get(target.host);
    return target && state ? noteOf(state.analysis(), target.index).trim() : '';
  }

  private _newRenderer(): WidgetRenderer | null {
    // The caller owns the renderer and disposes it unless it is placed.
    // eslint-disable-next-line jupyter/require-disposable-transfer
    const renderer = this._deps.rendermime.createRenderer(MARKDOWN_MIME);
    return isWidgetRenderer(renderer) ? renderer : null;
  }

  private async _present(
    adapter: IDocumentAdapter,
    mark: HTMLElement,
    generation: number
  ): Promise<void> {
    const note = this._noteFor(adapter, mark);
    const renderer = note === '' ? null : this._newRenderer();
    if (!renderer) {
      return;
    }
    let placed = false;
    try {
      placed = await this._renderAndPlace(renderer, note, mark, generation);
    } finally {
      if (!placed) {
        renderer.dispose();
      }
    }
  }

  private async _renderAndPlace(
    renderer: WidgetRenderer,
    note: string,
    mark: HTMLElement,
    generation: number
  ): Promise<boolean> {
    const ready = await renderNote(renderer, note);
    if (!ready || generation !== this._generation || !mark.isConnected) {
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
