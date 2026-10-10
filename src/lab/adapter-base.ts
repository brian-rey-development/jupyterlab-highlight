import { ISignal, Signal } from '@lumino/signaling';

export interface IChangeSource {
  connect(slot: () => void, thisArg?: object): boolean;
  disconnect(slot: () => void, thisArg?: object): boolean;
}

export abstract class AdapterBase {
  private readonly _changed = new Signal<this, void>(this);
  private _disposed = false;

  constructor(private readonly _trigger: IChangeSource) {
    _trigger.connect(this._emitChanged, this);
  }

  get changed(): ISignal<this, void> {
    return this._changed;
  }

  get isDisposed(): boolean {
    return this._disposed;
  }

  dispose(): void {
    if (this._disposed) {
      return;
    }
    this._disposed = true;
    this._trigger.disconnect(this._emitChanged, this);
    Signal.clearData(this);
  }

  private _emitChanged(): void {
    this._changed.emit();
  }
}
