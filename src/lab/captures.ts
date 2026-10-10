import type { IDisposable } from '@lumino/disposable';
import type { ICapture } from './selection';

const RELEASE_EVENTS: readonly string[] = [
  'selectionchange',
  'pointerdown',
  'keydown'
];

export interface ICaptureSource {
  /** The selection as it is right now, computed from the page. */
  live(): ICapture | null;
  /** True while the context menu is open, when interaction is expected. */
  isMenuOpen(): boolean;
}

/** Read access, enough for commands that only look at the selection. */
export interface ICaptureReader {
  active(): ICapture | null;
  take(): ICapture | null;
}

/**
 * The selection a context menu was opened for, or else the live one.
 * A held capture is dropped as soon as the page changes under it while
 * no menu is open, so a menu that never appeared cannot leave it behind.
 */
export class CaptureStore implements ICaptureReader, IDisposable {
  private _held: ICapture | null = null;
  private _memo: { readonly value: ICapture | null } | null = null;
  private _disposed = false;
  private readonly _onPageEvent = (): void => {
    if (!this._source.isMenuOpen()) {
      this.release();
    }
  };

  constructor(private readonly _source: ICaptureSource) {}

  get isDisposed(): boolean {
    return this._disposed;
  }

  hold(capture: ICapture | null): void {
    this.release();
    if (capture === null || this._disposed) {
      return;
    }
    this._held = capture;
    RELEASE_EVENTS.forEach(type =>
      document.addEventListener(type, this._onPageEvent, true)
    );
  }

  release(): void {
    if (this._held !== null) {
      RELEASE_EVENTS.forEach(type =>
        document.removeEventListener(type, this._onPageEvent, true)
      );
    }
    this._held = null;
    this._memo = null;
  }

  /** The held capture, else the live one, computed once per tick. */
  active(): ICapture | null {
    return this._held ?? this._liveOnce();
  }

  take(): ICapture | null {
    const capture = this.active();
    this.release();
    return capture;
  }

  dispose(): void {
    this.release();
    this._disposed = true;
  }

  private _liveOnce(): ICapture | null {
    if (this._memo === null) {
      this._memo = { value: this._source.live() };
      queueMicrotask(() => {
        this._memo = null;
      });
    }
    return this._memo.value;
  }
}
