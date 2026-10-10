import { IDisposable } from '@lumino/disposable';
import { REFOCUS_WINDOW_MS } from './constants';
import { findMark, IMarkAddress } from './marks';
import type { RenderedHosts } from './renderer';
import type { IDocumentAdapter } from './sources';
import { Timer } from './timer';

export function isIdle(): boolean {
  const active = document.activeElement;
  return active === null || active === document.body;
}

/**
 * After an edit the old marks are replaced. Focuses the first address that
 * exists in the next render, unless the user has moved focus meanwhile.
 */
export class MarkRefocus implements IDisposable {
  private readonly _timer = new Timer();
  private _disposed = false;

  constructor(
    private readonly _adapter: IDocumentAdapter,
    private readonly _hosts: RenderedHosts,
    private readonly _addresses: readonly IMarkAddress[]
  ) {
    _hosts.rendered.connect(this._onRendered, this);
    this._timer.start(() => this.dispose(), REFOCUS_WINDOW_MS);
  }

  get isDisposed(): boolean {
    return this._disposed;
  }

  dispose(): void {
    if (this._disposed) {
      return;
    }
    this._disposed = true;
    this._hosts.rendered.disconnect(this._onRendered, this);
    this._timer.dispose();
  }

  private _onRendered(): void {
    const marks = this._addresses.map(a =>
      findMark(this._adapter, this._hosts, a)
    );
    const mark = marks.find((m): m is HTMLElement => m !== null);
    if (mark && isIdle()) {
      mark.focus();
      this.dispose();
    }
  }
}
