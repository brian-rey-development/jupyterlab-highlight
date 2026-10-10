import { DisposableDelegate, IDisposable } from '@lumino/disposable';

type Leave = (byPointer: boolean) => void;

class OutsideWatch {
  private _pressing = false;

  constructor(
    private readonly _root: HTMLElement,
    private readonly _onLeave: Leave
  ) {}

  readonly onDown = (event: PointerEvent): void => {
    if (this._outside(event.target)) {
      this._pressing = true;
      this._onLeave(true);
    }
  };

  readonly onRelease = (): void => {
    this._pressing = false;
  };

  readonly onFocusOut = (event: FocusEvent): void => {
    if (this._outside(event.relatedTarget)) {
      this._onLeave(this._pressing);
    }
  };

  private _outside(target: EventTarget | null): boolean {
    return target instanceof Node && !this._root.contains(target);
  }
}

/**
 * Reports pointer presses and focus moves that leave the popover. The flag
 * tells a focus move caused by a click from one caused by the keyboard.
 */
export function watchOutside(root: HTMLElement, onLeave: Leave): IDisposable {
  const watch = new OutsideWatch(root, onLeave);
  document.addEventListener('pointerdown', watch.onDown, true);
  document.addEventListener('pointerup', watch.onRelease, true);
  document.addEventListener('pointercancel', watch.onRelease, true);
  root.addEventListener('focusout', watch.onFocusOut);
  return new DisposableDelegate(() => {
    document.removeEventListener('pointerdown', watch.onDown, true);
    document.removeEventListener('pointerup', watch.onRelease, true);
    document.removeEventListener('pointercancel', watch.onRelease, true);
  });
}
