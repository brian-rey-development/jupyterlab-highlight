import type { IDisposable } from '@lumino/disposable';
import type { IBox } from './geometry';
import type { Session } from './popover-session';
import type { PopoverView } from './popover-view';

export interface IShowOptions {
  readonly color: string;
  readonly note: string;
  readonly anchor: () => IBox | null;
  readonly restore: HTMLElement | null;
}

export interface IOpenPopover {
  readonly session: Session;
  readonly view: PopoverView;
  readonly restore: HTMLElement | null;
  readonly cleanup: IDisposable;
}

export function cancelEditing(view: PopoverView, close: () => void): void {
  if (view.isBusy) {
    return;
  }
  if (view.isAskingDiscard) {
    view.keepEditing();
  } else if (view.isDirty) {
    view.askDiscard(close);
  } else {
    close();
  }
}

export function leaveEditing(
  view: PopoverView,
  byPointer: boolean,
  close: () => void
): void {
  if (view.isBusy) {
    return;
  }
  if (!view.isDirty) {
    close();
  } else if (byPointer) {
    view.pulse();
  } else {
    view.attention();
  }
}

export async function runBusy(
  view: PopoverView,
  task: () => Promise<boolean>
): Promise<boolean> {
  if (view.isBusy) {
    return false;
  }
  view.setBusy(true);
  try {
    return await task();
  } finally {
    view.setBusy(false);
  }
}
