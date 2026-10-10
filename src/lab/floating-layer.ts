import { DisposableDelegate, IDisposable } from '@lumino/disposable';
import { ISignal, Signal } from '@lumino/signaling';

/** Tracks open editors so the hover preview never competes with them. */
export class FloatingLayer {
  private _open = 0;
  private readonly _changed = new Signal<this, boolean>(this);

  get changed(): ISignal<this, boolean> {
    return this._changed;
  }

  get hasEditor(): boolean {
    return this._open > 0;
  }

  enterEditor(): IDisposable {
    this._open += 1;
    this._changed.emit(true);
    return new DisposableDelegate(() => {
      this._open -= 1;
      this._changed.emit(this.hasEditor);
    });
  }
}

export const floatingLayer = new FloatingLayer();
