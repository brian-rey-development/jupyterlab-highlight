import { IRenderMimeRegistry, MimeModel } from '@jupyterlab/rendermime';
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import { IDisposable } from '@lumino/disposable';
import { Widget } from '@lumino/widgets';
import { Classes, MARKDOWN_MIME } from './constants';
import { boxOf, create, positionNear } from './dom';
import { markTarget } from './interactions';
import { noteOf } from './popover';
import type { RenderedHosts } from './renderer';
import type { IHighlightSettings } from './settings';
import type { IDocumentAdapter } from './sources';

const TOOLTIP_ID = 'jp-hl-tooltip';
const DESCRIBED_BY = 'aria-describedby';

export interface ITooltipDeps {
  rendermime: IRenderMimeRegistry;
  hosts: RenderedHosts;
  settings(): IHighlightSettings;
}

interface IShown {
  readonly mark: HTMLElement;
  readonly element: HTMLElement;
  readonly renderer: IRenderMime.IRenderer & Widget;
}

function isWidgetRenderer(
  renderer: IRenderMime.IRenderer
): renderer is IRenderMime.IRenderer & Widget {
  return renderer instanceof Widget;
}

/** Read-only preview of a note, shown after a short delay. */
export class NoteTooltip implements IDisposable {
  private _timer: number | null = null;
  private _generation = 0;
  private _shown: IShown | null = null;
  private _disposed = false;

  constructor(private readonly _deps: ITooltipDeps) {}

  get isDisposed(): boolean {
    return this._disposed;
  }

  show(adapter: IDocumentAdapter, mark: HTMLElement): void {
    this.hide();
    const generation = this._generation;
    const delay = this._deps.settings().tooltipDelay;
    this._timer = window.setTimeout(() => {
      this._timer = null;
      void this._present(adapter, mark, generation);
    }, delay);
  }

  hide(): void {
    this._generation += 1;
    if (this._timer !== null) {
      window.clearTimeout(this._timer);
      this._timer = null;
    }
    this._remove();
  }

  dispose(): void {
    if (!this._disposed) {
      this.hide();
      this._disposed = true;
    }
  }

  private _noteFor(adapter: IDocumentAdapter, mark: HTMLElement): string {
    const target = markTarget(adapter, this._deps.hosts, mark);
    const state = target && this._deps.hosts.get(target.host);
    return target && state ? noteOf(state.analysis(), target.index).trim() : '';
  }

  private async _present(
    adapter: IDocumentAdapter,
    mark: HTMLElement,
    generation: number
  ): Promise<void> {
    const note = this._noteFor(adapter, mark);
    const renderer =
      note === '' ? null : this._deps.rendermime.createRenderer(MARKDOWN_MIME);
    if (!renderer || !isWidgetRenderer(renderer)) {
      return;
    }
    const model = new MimeModel({
      data: { [MARKDOWN_MIME]: note },
      trusted: false
    });
    await renderer.renderModel(model);
    if (generation !== this._generation || !mark.isConnected) {
      renderer.dispose();
      return;
    }
    this._place(mark, renderer);
  }

  private _place(mark: HTMLElement, renderer: IShown['renderer']): void {
    const element = create('div', Classes.tooltipRoot, {
      id: TOOLTIP_ID,
      role: 'tooltip'
    });
    const body = create('div', Classes.tooltipBody);
    element.style.position = 'fixed';
    element.appendChild(body);
    document.body.appendChild(element);
    Widget.attach(renderer, body);
    positionNear(element, boxOf(mark.getBoundingClientRect()));
    mark.setAttribute(DESCRIBED_BY, TOOLTIP_ID);
    document.addEventListener('keydown', this._onKeyDown, true);
    this._shown = { mark, element, renderer };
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
    shown.element.remove();
  }

  private readonly _onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      this.hide();
    }
  };
}
