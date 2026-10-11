import {
  DisposableDelegate,
  DisposableSet,
  IDisposable
} from '@lumino/disposable';
import { HAS_NOTE_CLASS } from '../core';
import { KEYS, MARK_SELECTOR } from './constants';
import type { RenderedHosts } from './hosts';
import { capture, ICapture } from './selection';
import type { IDocumentAdapter } from './sources';
import { closestElement, isProgrammaticFocus } from './ui';

const NOTE_MARK_SELECTOR = `${MARK_SELECTOR}.${HAS_NOTE_CLASS}`;
const ACTIVATION_KEYS: readonly string[] = [KEYS.enter, KEYS.space];

export interface IInteractionHandlers {
  contextMenu(capture: ICapture | null): void;
  openMark(adapter: IDocumentAdapter, mark: HTMLElement): void;
  hoverMark(adapter: IDocumentAdapter, mark: HTMLElement | null): void;
}

function hasSelection(): boolean {
  const selection = window.getSelection();
  return selection !== null && !selection.isCollapsed;
}

function leavesMark(
  event: MouseEvent | FocusEvent,
  mark: HTMLElement
): boolean {
  const next = event.relatedTarget;
  return !(next instanceof Node && mark.contains(next));
}

function focusedMark(event: Event): HTMLElement | null {
  const { target } = event;
  const activated =
    event instanceof KeyboardEvent && ACTIVATION_KEYS.includes(event.key);
  return activated &&
    target instanceof HTMLElement &&
    target.matches(MARK_SELECTOR)
    ? target
    : null;
}

export class WidgetInteractions implements IDisposable {
  private readonly _listeners = new DisposableSet();

  constructor(
    private readonly _adapter: IDocumentAdapter,
    private readonly _hosts: RenderedHosts,
    private readonly _handlers: IInteractionHandlers
  ) {
    this._listen('contextmenu', event => this._onContextMenu(event));
    this._listen('click', event => this._onClick(event));
    this._listen('keydown', event => this._onKeyDown(event));
    this._listen('mouseover', event => this._onEnter(event));
    this._listen('mouseout', event => this._onLeave(event));
    this._listen('focusin', event => this._onEnter(event));
    this._listen('focusout', event => this._onLeave(event));
  }

  get isDisposed(): boolean {
    return this._listeners.isDisposed;
  }

  dispose(): void {
    this._listeners.dispose();
  }

  private _listen(type: string, listener: (event: Event) => void): void {
    const node = this._adapter.widget.node;
    node.addEventListener(type, listener);
    this._listeners.add(
      new DisposableDelegate(() => node.removeEventListener(type, listener))
    );
  }

  private _onContextMenu(event: Event): void {
    if (event instanceof MouseEvent && event.shiftKey) {
      this._handlers.contextMenu(null);
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    const selection = window.getSelection();
    this._handlers.contextMenu(
      capture(this._adapter, this._hosts, selection, target)
    );
  }

  private _onClick(event: Event): void {
    const mark = closestElement(event.target, MARK_SELECTOR);
    const onLink = closestElement(event.target, 'a') !== null;
    if (mark && !onLink && !hasSelection()) {
      this._handlers.openMark(this._adapter, mark);
    }
  }

  private _onKeyDown(event: Event): void {
    const mark = focusedMark(event);
    if (mark) {
      event.preventDefault();
      this._handlers.openMark(this._adapter, mark);
    }
  }

  private _onEnter(event: Event): void {
    if (event.type === 'focusin' && isProgrammaticFocus()) {
      return;
    }
    const mark = closestElement(event.target, NOTE_MARK_SELECTOR);
    if (mark) {
      this._handlers.hoverMark(this._adapter, mark);
    }
  }

  private _onLeave(event: Event): void {
    const mark = closestElement(event.target, NOTE_MARK_SELECTOR);
    const moved = event instanceof MouseEvent || event instanceof FocusEvent;
    if (mark && moved && leavesMark(event, mark)) {
      this._handlers.hoverMark(this._adapter, null);
    }
  }
}
