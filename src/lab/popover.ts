import { IDisposable } from '@lumino/disposable';
import {
  REFOCUS_AFTER_REMOVE_OFFSETS,
  REFOCUS_SAME_OFFSETS
} from './constants';
import { boxOf, firstBox, IBox } from './geometry';
import { MarkRefocus } from './mark-refocus';
import { neighbourAddresses } from './marks';
import { touchedMark } from './note-route';
import {
  attachEditor,
  cancelEditing,
  IEditorHooks,
  IOpenPopover,
  IShowOptions,
  leaveEditing
} from './popover-flow';
import { commitRemove, commitSave, ICommitDeps } from './popover-commit';
import {
  activeElement,
  failureOf,
  focusIndex,
  IPendingSession,
  markSession,
  pendingSession,
  selectionRange,
  Session
} from './popover-session';
import { IViewOptions, PopoverView } from './popover-view';
import { capture, ICapture, noteTarget } from './selection';
import type { IPaletteSource, ISettingsSource } from './settings';
import type { IDocumentAdapter } from './sources';
import { focusQuietly } from './ui';

export interface IPopoverDeps
  extends ICommitDeps, IPaletteSource, ISettingsSource {}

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
    const target = noteTarget(found);
    if (target !== 'new') {
      this._openNoted(found, target);
      return;
    }
    const session = pendingSession(found);
    if (session) {
      this._openFresh(session);
    } else {
      this._deps.actions.notify(failureOf(found));
    }
  }

  close(restoreFocus = false): void {
    const open = this._current;
    this._current = null;
    if (!open) {
      return;
    }
    open.cleanup.dispose();
    if (restoreFocus && open.restore?.isConnected) {
      focusQuietly(open.restore, true);
    }
  }

  dispose(): void {
    if (!this._disposed) {
      this.close();
      this._refocus?.dispose();
      this._disposed = true;
    }
  }

  private _openNoted(found: ICapture, target: 'edit-mark' | 'conflict'): void {
    const mark = target === 'edit-mark' && touchedMark(found, this._deps.hosts);
    if (mark) {
      this.openMark(found.adapter, mark);
      return;
    }
    const problem =
      target === 'conflict' ? 'conflicting-notes' : 'not-rendered';
    this._deps.actions.notify(found.failure ?? problem);
  }

  private _openFresh(session: IPendingSession): void {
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
      cleanup: attachEditor(view, options.anchor, this._hooks(view))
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

  private _hooks(view: PopoverView): IEditorHooks {
    return {
      lost: () => {
        if (!view.isDirty) {
          this.close(true);
        }
      },
      leave: byPointer => {
        if (this._current?.view === view) {
          leaveEditing(view, byPointer, () => this.close());
        }
      }
    };
  }

  private async _save(open: IOpenPopover): Promise<void> {
    const saved = await commitSave(this._deps, open, () => this._is(open));
    if (saved) {
      this.close(saved.kind === 'mark');
      this._refocusMark(saved, REFOCUS_SAME_OFFSETS);
    }
  }

  private async _remove(open: IOpenPopover): Promise<void> {
    const removed = await commitRemove(this._deps, open, () => this._is(open));
    if (removed) {
      this.close();
      this._refocusMark(removed, REFOCUS_AFTER_REMOVE_OFFSETS);
    }
  }

  private _is(open: IOpenPopover): boolean {
    return this._current === open;
  }

  private _refocusMark(session: Session, offsets: readonly number[]): void {
    const { adapter, segment } = session;
    const address = neighbourAddresses(
      segment.source.index,
      focusIndex(session),
      offsets
    );
    this._refocus?.dispose();
    this._refocus = new MarkRefocus(adapter, this._deps.hosts, address);
  }
}
