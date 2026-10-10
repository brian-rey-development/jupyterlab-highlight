import { IDisposable } from '@lumino/disposable';

export class Timer implements IDisposable {
  private _id: number | null = null;
  private _disposed = false;

  get isDisposed(): boolean {
    return this._disposed;
  }

  start(task: () => void, delay: number): void {
    this.cancel();
    this._id = window.setTimeout(() => {
      this._id = null;
      task();
    }, delay);
  }

  cancel(): void {
    if (this._id !== null) {
      window.clearTimeout(this._id);
      this._id = null;
    }
  }

  dispose(): void {
    this._disposed = true;
    this.cancel();
  }
}

/** For fire and forget work that nobody needs to cancel. */
export function runLater(task: () => void, delay: number): void {
  const timer = new Timer();
  timer.start(() => {
    timer.dispose();
    task();
  }, delay);
}
