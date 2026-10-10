import type { TranslationBundle } from '@jupyterlab/translation';
import {
  DisposableDelegate,
  DisposableSet,
  IDisposable
} from '@lumino/disposable';
import type { IAnalysis, IPaletteEntry, IRange } from '../core';
import type { HighlightActions } from './actions';
import { Classes } from './constants';
import { boxOf, create, IBox, positionNear } from './dom';
import { markTarget } from './interactions';
import type { RenderedHosts } from './renderer';
import { ICapture, ISegment, textSegment } from './selection';
import type { IHighlightSettings } from './settings';
import type { IDocumentAdapter, IMarkdownSource } from './sources';

const FIELD_ROWS = '4';

export interface IPopoverDeps {
  actions: HighlightActions;
  hosts: RenderedHosts;
  trans: TranslationBundle;
  settings(): IHighlightSettings;
  palette(): readonly IPaletteEntry[];
}

interface IViewHandlers {
  save(): void;
  remove(): void;
  cancel(): void;
  pick(color: string): void;
}

interface IViewOptions {
  readonly trans: TranslationBundle;
  readonly palette: readonly IPaletteEntry[];
  readonly color: string;
  readonly note: string;
  readonly canRemove: boolean;
  readonly handlers: IViewHandlers;
}

interface IMarkSession {
  readonly kind: 'mark';
  readonly adapter: IDocumentAdapter;
  readonly source: IMarkdownSource;
  readonly index: number;
}

interface IPendingSession {
  readonly kind: 'pending';
  readonly adapter: IDocumentAdapter;
  readonly segment: ISegment;
  readonly range: IRange;
}

type Session = IMarkSession | IPendingSession;

interface IOpenPopover {
  readonly session: Session;
  readonly view: PopoverView;
  readonly restore: HTMLElement | null;
  readonly cleanup: IDisposable;
}

export function noteOf(analysis: IAnalysis, index: number): string {
  const link = analysis.highlights[index]?.note;
  return link
    ? (analysis.definitions.get(link.identifier)?.markdown ?? '')
    : '';
}

function button(
  label: string,
  className: string,
  onClick: () => void
): HTMLButtonElement {
  const element = create('button', className, { type: 'button' });
  element.textContent = label;
  element.addEventListener('click', onClick);
  return element;
}

function isAccelEnter(event: KeyboardEvent): boolean {
  return event.key === 'Enter' && (event.ctrlKey || event.metaKey);
}

function selectionBox(): IBox | null {
  const selection = window.getSelection();
  const range =
    selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  return range ? boxOf(range.getBoundingClientRect()) : null;
}

class PopoverView implements IDisposable {
  readonly root: HTMLElement;
  private readonly _field: HTMLTextAreaElement;
  private readonly _swatches: ReadonlyMap<string, HTMLButtonElement>;
  private _color: string;

  constructor(options: IViewOptions) {
    const { trans, handlers } = options;
    this._color = options.color;
    this.root = create('div', Classes.popover, {
      role: 'dialog',
      'aria-label': trans.__('Highlight note')
    });
    this.root.style.position = 'fixed';
    this._swatches = this._buildSwatches(options);
    this._field = this._buildField(options);
    this.root.append(
      this._buildSwatchRow(),
      this._field,
      this._buildActions(options)
    );
    this.root.addEventListener('keydown', event =>
      this._onKeyDown(event, handlers)
    );
    this.setColor(options.color);
  }

  get note(): string {
    return this._field.value;
  }

  get color(): string {
    return this._color;
  }

  focus(): void {
    this._field.focus();
  }

  setColor(color: string): void {
    this._color = color;
    this._swatches.forEach((swatch, name) =>
      swatch.setAttribute('aria-pressed', String(name === color))
    );
  }

  get isDisposed(): boolean {
    return !this.root.isConnected;
  }

  dispose(): void {
    this.root.remove();
  }

  private _buildSwatches(
    options: IViewOptions
  ): Map<string, HTMLButtonElement> {
    const swatches = new Map<string, HTMLButtonElement>();
    options.palette.forEach(entry => {
      const swatch = create(
        'button',
        `${Classes.swatch} ${Classes.swatchPrefix}${entry.name}`,
        {
          type: 'button',
          'aria-label': entry.label,
          title: entry.label
        }
      );
      swatch.addEventListener('click', () => options.handlers.pick(entry.name));
      swatches.set(entry.name, swatch);
    });
    return swatches;
  }

  private _buildSwatchRow(): HTMLElement {
    const row = create('div', Classes.popoverSwatches, { role: 'group' });
    row.append(...this._swatches.values());
    return row;
  }

  private _buildField(options: IViewOptions): HTMLTextAreaElement {
    const field = create('textarea', Classes.popoverField, {
      rows: FIELD_ROWS,
      'aria-label': options.trans.__('Note'),
      placeholder: options.trans.__('Write a note in markdown')
    });
    field.value = options.note;
    return field;
  }

  private _buildActions(options: IViewOptions): HTMLElement {
    const { trans, handlers } = options;
    const actions = create('div', Classes.popoverActions);
    const save = button(
      trans.__('Save'),
      Classes.popoverPrimary,
      handlers.save
    );
    const cancel = button(trans.__('Cancel'), '', handlers.cancel);
    const remove = button(
      trans.__('Delete'),
      Classes.popoverDanger,
      handlers.remove
    );
    actions.append(save, cancel, ...(options.canRemove ? [remove] : []));
    return actions;
  }

  private _onKeyDown(event: KeyboardEvent, handlers: IViewHandlers): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      handlers.cancel();
    } else if (isAccelEnter(event)) {
      event.preventDefault();
      handlers.save();
    }
  }
}

/** The single note editor, shown for a highlight or for a fresh selection. */
export class NotePopover implements IDisposable {
  private _current: IOpenPopover | null = null;
  private _disposed = false;

  constructor(private readonly _deps: IPopoverDeps) {}

  get isDisposed(): boolean {
    return this._disposed;
  }

  openMark(adapter: IDocumentAdapter, mark: HTMLElement): void {
    const target = markTarget(adapter, this._deps.hosts, mark);
    if (!target) {
      return;
    }
    const { analysis } = textSegment(target.source);
    const highlight = analysis.highlights[target.index];
    if (!highlight) {
      return;
    }
    const session: IMarkSession = {
      kind: 'mark',
      adapter,
      source: target.source,
      index: target.index
    };
    const color = highlight.color ?? this._deps.settings().defaultColor;
    this._show(
      session,
      color,
      noteOf(analysis, target.index),
      boxOf(mark.getBoundingClientRect()),
      mark
    );
  }

  openPending(capture: ICapture): void {
    const [segment] = capture.segments;
    const range = segment?.range ?? null;
    if (!segment || !range || capture.segments.length > 1) {
      this._deps.actions.notify(
        capture.failure ?? (segment ? 'needs-single-block' : 'no-selection')
      );
      return;
    }
    const session: IPendingSession = {
      kind: 'pending',
      adapter: capture.adapter,
      segment,
      range
    };
    const active =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const anchor =
      selectionBox() ??
      boxOf(capture.adapter.widget.node.getBoundingClientRect());
    this._show(session, this._deps.settings().defaultColor, '', anchor, active);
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
      this._disposed = true;
    }
  }

  private _show(
    session: Session,
    color: string,
    note: string,
    anchor: IBox,
    restore: HTMLElement | null
  ): void {
    this.close();
    const view = new PopoverView({
      trans: this._deps.trans,
      palette: this._deps.palette(),
      color,
      note,
      canRemove: session.kind === 'mark',
      handlers: this._handlers(() => open)
    });
    const open: IOpenPopover = {
      session,
      view,
      restore,
      cleanup: this._attach(view, anchor)
    };
    this._current = open;
    view.focus();
  }

  private _attach(view: PopoverView, anchor: IBox): IDisposable {
    document.body.appendChild(view.root);
    positionNear(view.root, anchor);
    const onPointerDown = (event: PointerEvent): void => {
      if (!(event.target instanceof Node && view.root.contains(event.target))) {
        this.close();
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    const cleanup = new DisposableSet();
    cleanup.add(view);
    cleanup.add(
      new DisposableDelegate(() =>
        document.removeEventListener('pointerdown', onPointerDown, true)
      )
    );
    return cleanup;
  }

  private _handlers(open: () => IOpenPopover): IViewHandlers {
    return {
      save: () => void this._save(open()),
      remove: () => void this._remove(open()),
      cancel: () => this.close(true),
      pick: color => void this._pick(open(), color)
    };
  }

  private async _save(open: IOpenPopover): Promise<void> {
    const { session, view } = open;
    const saved =
      session.kind === 'mark'
        ? await this._saveMark(session, view.note)
        : await this._savePending(session, view.note, view.color);
    if (saved && this._current === open) {
      this.close(true);
    }
  }

  private _saveMark(session: IMarkSession, note: string): Promise<boolean> {
    const segment = textSegment(session.source);
    if (note.trim() === noteOf(segment.analysis, session.index).trim()) {
      return Promise.resolve(true);
    }
    return this._deps.actions.setNote(
      session.adapter,
      segment,
      session.index,
      note
    );
  }

  private _savePending(
    session: IPendingSession,
    note: string,
    color: string
  ): Promise<boolean> {
    const { actions } = this._deps;
    return actions.highlightWithNote(
      session.adapter,
      session.segment,
      session.range,
      color,
      note
    );
  }

  private async _remove(open: IOpenPopover): Promise<void> {
    const { session } = open;
    if (session.kind !== 'mark') {
      return;
    }
    const segment = textSegment(session.source);
    const removed = await this._deps.actions.removeAt(
      session.adapter,
      segment,
      session.index
    );
    if (removed && this._current === open) {
      this.close();
    }
  }

  private async _pick(open: IOpenPopover, color: string): Promise<void> {
    const { session, view } = open;
    if (session.kind === 'pending') {
      view.setColor(color);
      return;
    }
    const segment = textSegment(session.source);
    const done = await this._deps.actions.recolor(
      session.adapter,
      segment,
      session.index,
      color
    );
    if (done && this._current === open) {
      view.setColor(color);
    }
  }
}
