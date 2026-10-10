import { DisposableDelegate, IDisposable } from '@lumino/disposable';
import { IBox, isInViewport, positionNear } from './dom';

function placeNear(element: HTMLElement, anchor: () => IBox | null): boolean {
  const box = anchor();
  if (box) {
    positionNear(element, box);
  }
  return box !== null && isInViewport(box);
}

function follow(
  element: HTMLElement,
  anchor: () => IBox | null,
  onLost: () => void
): IDisposable {
  const update = (): void => {
    if (!placeNear(element, anchor)) {
      onLost();
    }
  };
  window.addEventListener('scroll', update, true);
  window.addEventListener('resize', update);
  return new DisposableDelegate(() => {
    window.removeEventListener('scroll', update, true);
    window.removeEventListener('resize', update);
  });
}

/**
 * Put a fixed positioned element in the page and keep it next to its
 * anchor while the page scrolls or resizes. `onLost` runs when the anchor
 * is gone or has left the viewport. Disposing removes the element.
 */
export function attachFloating(
  element: HTMLElement,
  anchor: () => IBox | null,
  onLost: () => void
): IDisposable {
  if (!element.isConnected) {
    document.body.appendChild(element);
  }
  placeNear(element, anchor);
  const following = follow(element, anchor, onLost);
  return new DisposableDelegate(() => {
    following.dispose();
    element.remove();
  });
}
