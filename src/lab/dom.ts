import { IDisposable } from '@lumino/disposable';
import { Classes, FLASH_DURATION_MS, KEYS } from './constants';

export interface IBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface IPoint {
  readonly left: number;
  readonly top: number;
}

export type KeyIntent = 'cancel' | 'commit';

const ANCHOR_GAP_PX = 6;
const VIEWPORT_MARGIN_PX = 8;
const FLASH_DURATION_VARIABLE = '--jp-hl-flash-duration';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, Math.max(max, min)));
}

/**
 * Place a box below the anchor, or above it when there is no room below,
 * and keep it fully inside the viewport.
 */
export function placeBox(anchor: IBox, size: IBox, viewport: IBox): IPoint {
  const maxLeft = viewport.width - size.width - VIEWPORT_MARGIN_PX;
  const maxTop = viewport.height - size.height - VIEWPORT_MARGIN_PX;
  const below = anchor.top + anchor.height + ANCHOR_GAP_PX;
  const above = anchor.top - size.height - ANCHOR_GAP_PX;
  const top = below <= maxTop || above < VIEWPORT_MARGIN_PX ? below : above;
  return {
    left: clamp(anchor.left, VIEWPORT_MARGIN_PX, maxLeft),
    top: clamp(top, VIEWPORT_MARGIN_PX, maxTop)
  };
}

export function boxOf(rect: DOMRect): IBox {
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height
  };
}

/** The first line box, so a mark that wraps is anchored where it starts. */
export function firstBox(source: Element | Range): IBox | null {
  const [first] = Array.from(source.getClientRects());
  return first ? boxOf(first) : null;
}

export function isInViewport(box: IBox): boolean {
  return (
    box.left + box.width > 0 &&
    box.top + box.height > 0 &&
    box.left < window.innerWidth &&
    box.top < window.innerHeight
  );
}

/** Move a fixed positioned element next to the anchor. */
export function positionNear(element: HTMLElement, anchor: IBox): void {
  const viewport = {
    left: 0,
    top: 0,
    width: window.innerWidth,
    height: window.innerHeight
  };
  const size = boxOf(element.getBoundingClientRect());
  const point = placeBox(anchor, size, viewport);
  element.style.left = `${point.left}px`;
  element.style.top = `${point.top}px`;
}

export function create<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  attributes: Readonly<Record<string, string>> = {}
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  Object.entries(attributes).forEach(([name, value]) =>
    element.setAttribute(name, value)
  );
  return element;
}

export function closestElement(
  target: EventTarget | null,
  selector: string
): HTMLElement | null {
  return target instanceof Element
    ? target.closest<HTMLElement>(selector)
    : null;
}

/** Escape cancels, Ctrl or Cmd with Enter commits, anything else is ignored. */
export function keyIntent(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey'>
): KeyIntent | null {
  if (event.key === KEYS.escape) {
    return 'cancel';
  }
  const accel = event.ctrlKey || event.metaKey;
  return event.key === KEYS.enter && accel ? 'commit' : null;
}

/** A restartable one shot timeout. */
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

/** The duration lives here only; the stylesheet reads the variable. */
export function flash(element: HTMLElement): void {
  element.style.setProperty(FLASH_DURATION_VARIABLE, `${FLASH_DURATION_MS}ms`);
  element.classList.add(Classes.flash);
  window.setTimeout(() => {
    element.classList.remove(Classes.flash);
    element.style.removeProperty(FLASH_DURATION_VARIABLE);
  }, FLASH_DURATION_MS);
}
