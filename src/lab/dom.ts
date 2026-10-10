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

const ANCHOR_GAP_PX = 6;
const VIEWPORT_MARGIN_PX = 8;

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
