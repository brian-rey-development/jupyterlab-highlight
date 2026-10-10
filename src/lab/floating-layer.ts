import { DisposableDelegate, IDisposable } from '@lumino/disposable';
import { ISignal, Signal } from '@lumino/signaling';

export interface IFloatingLayer {
  readonly changed: ISignal<unknown, boolean>;
  readonly hasEditor: boolean;
  enterEditor(): IDisposable;
}

/** Tracks open editors so the hover preview never competes with them. */
class FloatingLayer implements IFloatingLayer {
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

export const floatingLayer: IFloatingLayer = new FloatingLayer();
