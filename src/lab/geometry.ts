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
