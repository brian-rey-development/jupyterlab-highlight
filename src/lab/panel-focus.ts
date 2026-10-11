import { MutableRefObject, RefObject, useEffect, useRef } from 'react';
import { Classes } from './constants';

interface IRemovedFocus {
  readonly index: number;
  readonly count: number;
}

export const TITLE_SELECTOR = `.${Classes.panelText}`;
export const DELETE_SELECTOR = `.${Classes.panelButtons} button`;

function focusItem(
  list: HTMLUListElement | null,
  selector: string,
  index: number
): void {
  const items = list?.querySelectorAll<HTMLElement>(selector);
  items?.[index]?.focus();
}

function settleFocus(
  pending: MutableRefObject<IRemovedFocus | null>,
  list: HTMLUListElement | null,
  selector: string,
  count: number
): void {
  const target = pending.current;
  if (target && count < target.count) {
    pending.current = null;
    focusItem(list, selector, Math.min(target.index, count - 1));
  }
}

type RemovalFocus = readonly [
  RefObject<HTMLUListElement>,
  (index: number) => void
];

/**
 * After an item is removed, focus moves to the item that took its place,
 * or to `fallback` when it was the last one.
 */
export function useRemovalFocus(
  count: number,
  fallback: () => void,
  selector: string = TITLE_SELECTOR
): RemovalFocus {
  const list = useRef<HTMLUListElement>(null);
  const pending = useRef<IRemovedFocus | null>(null);
  useEffect(
    () => settleFocus(pending, list.current, selector, count),
    [count, selector]
  );
  const removed = (index: number): void => {
    if (count <= 1) {
      fallback();
    } else {
      pending.current = { index, count };
    }
  };
  return [list, removed];
}
