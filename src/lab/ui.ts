import { Classes, FLASH_DURATION_MS } from './constants';
import { runLater } from './timer';

const FLASH_DURATION_VARIABLE = '--jp-hl-flash-duration';
const NEXT_TICK_MS = 0;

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

/** The duration lives here only; the stylesheet reads the variable. */
export function flash(element: HTMLElement): void {
  element.style.setProperty(FLASH_DURATION_VARIABLE, `${FLASH_DURATION_MS}ms`);
  element.classList.add(Classes.flash);
  runLater(() => {
    element.classList.remove(Classes.flash);
    element.style.removeProperty(FLASH_DURATION_VARIABLE);
  }, FLASH_DURATION_MS);
}

export function focusSoon(element: HTMLElement, preventScroll = false): void {
  runLater(() => element.focus({ preventScroll }), NEXT_TICK_MS);
}
