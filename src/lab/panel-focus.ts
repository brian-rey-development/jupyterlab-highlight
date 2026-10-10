import { MutableRefObject, RefObject, useEffect, useRef } from 'react';
import { Classes } from './constants';

interface IRemovedFocus {
  readonly index: number;
  readonly count: number;
}

function focusTitle(list: HTMLUListElement | null, index: number): void {
  const titles = list?.querySelectorAll<HTMLElement>(`.${Classes.panelText}`);
  titles?.[index]?.focus();
}

function settleFocus(
  pending: MutableRefObject<IRemovedFocus | null>,
  list: HTMLUListElement | null,
  count: number
): void {
  const target = pending.current;
  if (target && count < target.count) {
    pending.current = null;
    focusTitle(list, Math.min(target.index, count - 1));
  }
}

type RemovalFocus = readonly [
  RefObject<HTMLUListElement>,
  (index: number) => void
];

export function useRemovalFocus(
  count: number,
  fallback: () => void
): RemovalFocus {
  const list = useRef<HTMLUListElement>(null);
  const pending = useRef<IRemovedFocus | null>(null);
  useEffect(() => settleFocus(pending, list.current, count), [count]);
  const removed = (index: number): void => {
    if (count <= 1) {
      fallback();
    } else {
      pending.current = { index, count };
    }
  };
  return [list, removed];
}
