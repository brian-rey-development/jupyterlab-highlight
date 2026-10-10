import type { TranslationBundle } from '@jupyterlab/translation';
import {
  DisposableDelegate,
  DisposableSet,
  IDisposable
} from '@lumino/disposable';
import {
  COLOR_CLASS_PREFIX,
  HAS_NOTE_CLASS,
  IPaletteEntry,
  MISSING_NOTE_CLASS,
  renderedOffset
} from '../core';
import {
  Classes,
  KEYS,
  MARK_SELECTOR,
  REFOCUS_WINDOW_MS,
  RENDERED_SELECTOR
} from './constants';
import { closestElement, Timer } from './dom';
import { capture, ICapture } from './selection';
import type { Decorator, RenderedHosts } from './renderer';
import type { IDocumentAdapter, IMarkdownSource } from './sources';

const NOTE_MARK_SELECTOR = `${MARK_SELECTOR}.${HAS_NOTE_CLASS}`;
const ACTIVATION_KEYS: readonly string[] = [KEYS.enter, KEYS.space];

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

/** A highlight addressed by source and position, stable across re-renders. */
export interface IMarkAddress {
  readonly sourceIndex: number;
  readonly index: number;
}

export interface IDecoratorDeps {
  readonly trans: TranslationBundle;
  palette(): readonly IPaletteEntry[];
  defaultColor(): string;
}

export function markTarget(
  adapter: IDocumentAdapter,
  hosts: RenderedHosts,
  mark: HTMLElement
): IMarkTarget | null {
  const host = closestElement(mark, RENDERED_SELECTOR);
  const source = host ? adapter.sourceOfNode(host) : null;
  const index = host ? (hosts.get(host)?.marks.indexOf(mark) ?? -1) : -1;
  return host && source && index >= 0 ? { host, source, index } : null;
}

/** The rendered mark for an address, or null when the render is out of date. */
export function findMark(
  adapter: IDocumentAdapter,
  hosts: RenderedHosts,
  { sourceIndex, index }: IMarkAddress
): HTMLElement | null {
  const source = adapter.sources().find(s => s.index === sourceIndex);
  const host = source?.host() ?? null;
  const state = host ? hosts.get(host) : undefined;
  if (!source || !state) {
    return null;
  }
  const current = renderedOffset(source.text(), state.source) !== null;
  return current ? (state.marks[index] ?? null) : null;
}

function isIdle(): boolean {
  const active = document.activeElement;
  return active === null || active === document.body;
}

/**
 * After an edit the old marks are replaced. Focuses the first address that
 * exists in the next render, unless the user has moved focus meanwhile.
 */
export class MarkRefocus implements IDisposable {
  private readonly _timer = new Timer();
  private _disposed = false;

  constructor(
    private readonly _adapter: IDocumentAdapter,
    private readonly _hosts: RenderedHosts,
    private readonly _addresses: readonly IMarkAddress[]
  ) {
    _hosts.rendered.connect(this._onRendered, this);
    this._timer.start(() => this.dispose(), REFOCUS_WINDOW_MS);
  }

  get isDisposed(): boolean {
    return this._disposed;
  }

  dispose(): void {
    if (this._disposed) {
      return;
    }
    this._disposed = true;
    this._hosts.rendered.disconnect(this._onRendered, this);
    this._timer.dispose();
  }

  private _onRendered(): void {
    const marks = this._addresses.map(a =>
      findMark(this._adapter, this._hosts, a)
    );
    const mark = marks.find((m): m is HTMLElement => m !== null);
    if (mark && isIdle()) {
      mark.focus();
      this.dispose();
    }
  }
}

function colorLabel(
  mark: HTMLElement,
  { palette, defaultColor }: IDecoratorDeps
): string {
  const named = Array.from(mark.classList).find(name =>
    name.startsWith(COLOR_CLASS_PREFIX)
  );
  const color = named ? named.slice(COLOR_CLASS_PREFIX.length) : defaultColor();
  return palette().find(entry => entry.name === color)?.label ?? color;
}

function noteState(trans: TranslationBundle, mark: HTMLElement): string[] {
  if (mark.classList.contains(HAS_NOTE_CLASS)) {
    return [trans.__('has note')];
  }
  return mark.classList.contains(MISSING_NOTE_CLASS)
    ? [trans.__('note missing')]
    : [];
}

function accessibleName(mark: HTMLElement, deps: IDecoratorDeps): string {
  const { trans } = deps;
  const parts = [
    mark.textContent?.trim() ?? '',
    colorLabel(mark, deps),
    ...noteState(trans, mark)
  ];
  return parts.reduce((all, part) => trans.__('%1, %2', all, part));
}

/** Makes marks reachable by keyboard and announced by screen readers. */
export function createMarkDecorator(deps: IDecoratorDeps): Decorator {
  return (_host, state) =>
    state.marks.forEach(mark => {
      mark.classList.add(Classes.interactive);
      mark.setAttribute('tabindex', '0');
      mark.setAttribute('role', 'button');
      mark.setAttribute('aria-roledescription', deps.trans.__('highlight'));
      mark.setAttribute('aria-label', accessibleName(mark, deps));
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
