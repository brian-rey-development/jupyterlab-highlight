import type { TranslationBundle } from '@jupyterlab/translation';
import {
  DisposableDelegate,
  DisposableSet,
  IDisposable
} from '@lumino/disposable';
import type { IPaletteEntry } from '../core';
import type { HighlightActions } from './actions';
import { boxOf, firstBox, IBox } from './dom';
import { attachFloating } from './floating';
import { MarkRefocus } from './interactions';
import {
  activeElement,
  failureOf,
  markSession,
  pendingSession,
  saveSession,
  selectionRange,
  Session
} from './popover-session';
import { IViewOptions, PopoverView } from './popover-view';
import type { RenderedHosts } from './renderer';
import { capture, ICapture } from './selection';
import type { IHighlightSettings } from './settings';
import type { IDocumentAdapter } from './sources';

export interface IPopoverDeps {
  actions: HighlightActions;
  hosts: RenderedHosts;
  trans: TranslationBundle;
  settings(): IHighlightSettings;
  palette(): readonly IPaletteEntry[];
}

interface IShowOptions {
  readonly color: string;
  readonly note: string;
  readonly anchor: () => IBox | null;
  readonly restore: HTMLElement | null;
}

interface IOpenPopover {
  readonly session: Session;
  readonly view: PopoverView;
  readonly restore: HTMLElement | null;
  readonly cleanup: IDisposable;
  busy: boolean;
}

/**
 * The single note editor, shown for a highlight or for a fresh selection.
 * A draft that differs from what was opened is never dropped silently. A
 * click or focus change outside keeps the popover open and draws attention
 * to it, and Escape or Cancel asks before discarding.
 */
export class NotePopover implements IDisposable {
  private _current: IOpenPopover | null = null;
  private _refocus: IDisposable | null = null;
  private _disposed = false;

  constructor(private readonly _deps: IPopoverDeps) {}

  get isDisposed(): boolean {
    return this._disposed;
  }

  openMark(adapter: IDocumentAdapter, mark: HTMLElement): void {
    const found = capture(adapter, this._deps.hosts, null, mark);
    const [segment] = found?.segments ?? [];
    if (found && !segment) {
      this._deps.actions.notify(found.failure ?? 'not-rendered');
    }
    const session = segment && markSession(adapter, segment, this._color());
    if (session) {
      const { color, note } = session;
      const anchor = (): IBox | null => firstBox(mark);
      this._show(session, { color, note, anchor, restore: mark });
    }
  }

  openPending(found: ICapture): void {
    const session = pendingSession(found);
    if (!session) {
      this._deps.actions.notify(failureOf(found));
      return;
    }
    const { adapter } = session;
    const selected = selectionRange();
    const fallback = (): IBox =>
      boxOf(adapter.widget.node.getBoundingClientRect());
    this._show(session, {
      color: this._color(),
      note: '',
      anchor: () => (selected && firstBox(selected)) || fallback(),
      restore: activeElement()
    });
  }

  close(restoreFocus = false): void {
    const open = this._current;
    this._current = null;
    if (!open) {
      return;
    }
    open.cleanup.dispose();
    if (restoreFocus && open.restore?.isConnected) {
      open.restore.focus();
    }
  }

  dispose(): void {
    if (!this._disposed) {
      this.close();
      this._refocus?.dispose();
      this._disposed = true;
    }
  }

  private _color(): string {
    return this._deps.settings().defaultColor;
  }

  private _show(session: Session, options: IShowOptions): void {
    if (this._current?.view.isDirty) {
      this._current.view.attention();
      return;
    }
    this.close();
    const view = new PopoverView(
      this._viewOptions(session, options, () => open)
    );
    const open: IOpenPopover = {
      session,
      view,
      restore: options.restore,
      cleanup: this._attach(view, options.anchor),
      busy: false
    };
    this._current = open;
    view.focus();
  }

  private _viewOptions(
    session: Session,
    { color, note }: IShowOptions,
    open: () => IOpenPopover
  ): IViewOptions {
    return {
      trans: this._deps.trans,
      palette: this._deps.palette(),
      color,
      note,
      canRemove: session.kind === 'mark',
      handlers: {
        save: () => void this._save(open()),
        remove: () => void this._remove(open()),
        cancel: () => this._cancel(open()),
        pick: pick => open().view.setColor(pick)
      }
    };
  }

  private _attach(view: PopoverView, anchor: () => IBox | null): IDisposable {
    const cleanup = new DisposableSet();
    const lost = (): void => {
      if (!view.isDirty) {
        this.close();
      }
    };
    cleanup.add(attachFloating(view.root, anchor, lost));
    cleanup.add(view);
    cleanup.add(this._watchOutside(view));
    return cleanup;
  }

  private _watchOutside(view: PopoverView): IDisposable {
    const leave = (target: EventTarget | null): void => {
      const outside = target instanceof Node && !view.root.contains(target);
      const open = this._current;
      if (outside && open?.view === view && !open.busy) {
        this._leave(open);
      }
    };
    const onPointerDown = (event: PointerEvent): void => leave(event.target);
    const onFocusOut = (event: FocusEvent): void => leave(event.relatedTarget);
    document.addEventListener('pointerdown', onPointerDown, true);
    view.root.addEventListener('focusout', onFocusOut);
    return new DisposableDelegate(() =>
      document.removeEventListener('pointerdown', onPointerDown, true)
    );
  }

  private _leave(open: IOpenPopover): void {
    if (open.view.isDirty) {
      open.view.attention();
    } else {
      this.close();
    }
  }

  private _cancel(open: IOpenPopover): void {
    const { view } = open;
    if (view.isAskingDiscard) {
      view.keepEditing();
    } else if (view.isDirty) {
      view.askDiscard(() => this.close(true));
    } else {
      this.close(true);
    }
  }

  private async _guarded(
    open: IOpenPopover,
    task: () => Promise<boolean>
  ): Promise<boolean> {
    if (open.busy) {
      return false;
    }
    open.busy = true;
    open.view.setBusy(true);
    try {
      return (await task()) && this._current === open;
    } finally {
      open.busy = false;
      open.view.setBusy(false);
    }
  }

  private async _save(open: IOpenPopover): Promise<void> {
    const { session, view } = open;
    const task = (): Promise<boolean> =>
      saveSession(this._deps.actions, session, view);
    if (await this._guarded(open, task)) {
      this.close(true);
      this._refocusMark(session, [0]);
    }
  }

  private async _remove(open: IOpenPopover): Promise<void> {
    const { session } = open;
    if (session.kind !== 'mark') {
      return;
    }
    const { adapter, segment, index } = session;
    const task = (): Promise<boolean> =>
      this._deps.actions.removeAt(adapter, segment, index);
    if (await this._guarded(open, task)) {
      this.close();
      this._refocusMark(session, [0, -1]);
    }
  }

  private _refocusMark(session: Session, offsets: readonly number[]): void {
    if (session.kind !== 'mark') {
      return;
    }
    const sourceIndex = session.segment.source.index;
    const addresses = offsets
      .map(offset => ({ sourceIndex, index: session.index + offset }))
      .filter(address => address.index >= 0);
    this._refocus?.dispose();
    this._refocus = new MarkRefocus(
      session.adapter,
      this._deps.hosts,
      addresses
    );
  }
}
