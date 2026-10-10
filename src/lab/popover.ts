import { DisposableSet, IDisposable } from '@lumino/disposable';
import type { TranslationBundle } from '@jupyterlab/translation';
import type { HighlightActions } from './actions';
import { attachFloating } from './floating';
import { floatingLayer } from './floating-layer';
import { boxOf, firstBox, IBox } from './geometry';
import { MarkRefocus } from './mark-refocus';
import { neighbourAddresses } from './marks';
import {
  cancelEditing,
  IOpenPopover,
  IShowOptions,
  leaveEditing,
  runBusy
} from './popover-flow';
import { watchOutside } from './popover-outside';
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
import type { IDocumentAdapter } from './sources';
import {
  REFOCUS_AFTER_REMOVE_OFFSETS,
  REFOCUS_SAME_OFFSETS
} from './ui-constants';
import type { IPaletteSource, ISettingsSource } from './ui-deps';

export interface IPopoverDeps extends IPaletteSource, ISettingsSource {
  readonly actions: HighlightActions;
  readonly hosts: RenderedHosts;
  readonly trans: TranslationBundle;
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
    const session = segment && markSession(adapter, segment, this._color());
    if (!session) {
      this._deps.actions.notify(found?.failure ?? 'not-rendered');
      return;
    }
    const { color, note } = session;
    const anchor = (): IBox | null => firstBox(mark);
    this._show(session, { color, note, anchor, restore: mark });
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
      cleanup: this._attach(view, options.anchor)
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
        cancel: () => cancelEditing(open().view, () => this.close(true)),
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
    cleanup.add(floatingLayer.enterEditor());
    cleanup.add(attachFloating(view.root, anchor, lost));
    cleanup.add(view);
    cleanup.add(
      watchOutside(view.root, byPointer => {
        if (this._current?.view === view) {
          leaveEditing(view, byPointer, () => this.close());
        }
      })
    );
    return cleanup;
  }

  private async _guarded(
    open: IOpenPopover,
    task: () => Promise<boolean>
  ): Promise<boolean> {
    return (await runBusy(open.view, task)) && this._current === open;
  }

  private async _save(open: IOpenPopover): Promise<void> {
    const { session, view } = open;
    const task = (): Promise<boolean> =>
      saveSession(this._deps.actions, session, view);
    if (await this._guarded(open, task)) {
      this.close(true);
      this._refocusMark(session, REFOCUS_SAME_OFFSETS);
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
      this._refocusMark(session, REFOCUS_AFTER_REMOVE_OFFSETS);
    }
  }

  private _refocusMark(session: Session, offsets: readonly number[]): void {
    if (session.kind === 'mark') {
      const { adapter, segment, index } = session;
      const address = neighbourAddresses(segment.source.index, index, offsets);
      this._refocus?.dispose();
      this._refocus = new MarkRefocus(adapter, this._deps.hosts, address);
    }
  }
}
