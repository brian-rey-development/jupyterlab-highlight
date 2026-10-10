import { DisposableDelegate, IDisposable } from '@lumino/disposable';
import type { ISignal } from '@lumino/signaling';

export function connectedUntilDisposed<S, A>(
  signal: ISignal<S, A>,
  slot: (sender: S, args: A) => void
): IDisposable {
  signal.connect(slot);
  return new DisposableDelegate(() => signal.disconnect(slot));
}
