import type { TranslationBundle } from '@jupyterlab/translation';
import {
  DisposableDelegate,
  DisposableSet,
  IDisposable
} from '@lumino/disposable';
import { HAS_NOTE_CLASS } from '../core';
import { Classes } from './constants';
import { closestElement } from './dom';
import { capture, ICapture } from './selection';
import type { Decorator, RenderedHosts } from './renderer';
import type { IDocumentAdapter, IMarkdownSource } from './sources';

const MARK_SELECTOR = `mark.${Classes.mark}`;
const NOTE_MARK_SELECTOR = `${MARK_SELECTOR}.${HAS_NOTE_CLASS}`;
const ACTIVATION_KEYS: readonly string[] = ['Enter', ' '];
const LABEL_SEPARATOR = ', ';

export interface IInteractionHandlers {
  contextMenu(capture: ICapture | null): void;
  openMark(adapter: IDocumentAdapter, mark: HTMLElement): void;
  hoverMark(adapter: IDocumentAdapter, mark: HTMLElement | null): void;
}

/** Where a rendered `<mark>` lives in the document sources. */
export interface IMarkTarget {
  readonly host: HTMLElement;
  readonly source: IMarkdownSource;
  /** Index of the highlight in the analysis of the source. */
  readonly index: number;
}

export function markTarget(
  adapter: IDocumentAdapter,
  hosts: RenderedHosts,
  mark: HTMLElement
): IMarkTarget | null {
  const host = closestElement(mark, `.${Classes.rendered}`);
  const source = host ? adapter.sourceOfNode(host) : null;
  const index = host ? (hosts.get(host)?.marks.indexOf(mark) ?? -1) : -1;
  return host && source && index >= 0 ? { host, source, index } : null;
}

/** Makes marks reachable by keyboard and announced by screen readers. */
export function createMarkDecorator(trans: TranslationBundle): Decorator {
  return (_host, state) =>
    state.marks.forEach(mark => {
      const parts = [
        mark.textContent?.trim() ?? '',
        trans.__('highlight'),
        ...(mark.classList.contains(HAS_NOTE_CLASS)
          ? [trans.__('has note')]
          : [])
      ];
      mark.classList.add(Classes.interactive);
      mark.setAttribute('tabindex', '0');
      mark.setAttribute('role', 'button');
      mark.setAttribute('aria-label', parts.join(LABEL_SEPARATOR));
    });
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

/** Pointer, keyboard and menu listeners for one document widget. */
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
