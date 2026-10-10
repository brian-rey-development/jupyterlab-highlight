import { DisposableDelegate, IDisposable } from '@lumino/disposable';
import { IBox, isInViewport, positionNear } from './geometry';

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
