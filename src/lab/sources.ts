import { MarkdownCell } from '@jupyterlab/cells';
import type { MarkdownDocument } from '@jupyterlab/markdownviewer';
import type { NotebookPanel } from '@jupyterlab/notebook';
import { IDisposable } from '@lumino/disposable';
import { ISignal, Signal } from '@lumino/signaling';
import type { Widget } from '@lumino/widgets';
import type { IEdit } from '../core';

const MARKDOWN_OUTPUT_SELECTOR = '.jp-MarkdownOutput';

/** The parts of a Yjs backed text model the extension relies on. */
interface ITextModel {
  getSource(): string;
  updateSource(start: number, end: number, value?: string): void;
  transact(fn: () => void): void;
}

interface IChangeSource {
  connect(slot: () => void, thisArg?: object): boolean;
  disconnect(slot: () => void, thisArg?: object): boolean;
}

function isTextModel(value: unknown): value is ITextModel {
  return (
    typeof value === 'object' &&
    value !== null &&
    'getSource' in value &&
    typeof value.getSource === 'function' &&
    'updateSource' in value &&
    typeof value.updateSource === 'function' &&
    'transact' in value &&
    typeof value.transact === 'function'
  );
}

function applyDescending(model: ITextModel, edits: readonly IEdit[]): void {
  [...edits]
    .sort((a, b) => b.start - a.start)
    .forEach(edit => model.updateSource(edit.start, edit.end, edit.text));
}

/** One piece of markdown: a whole `.md` file or one notebook cell. */
export interface IMarkdownSource {
  /** 0 for a file, the cell index for a notebook. */
  readonly index: number;
  readonly isCell: boolean;
  text(): string;
  /** False once the file or cell behind this source is gone. */
  isAlive(): boolean;
  /** The rendered markdown element, or null while not rendered. */
  host(): HTMLElement | null;
  /** Apply edits against `text()` in one undoable transaction. */
  apply(edits: readonly IEdit[]): void;
  /** Re-render now instead of waiting for the debounce. */
  refresh(): void;
}

/** A document whose markdown can carry highlights. */
export interface IDocumentAdapter extends IDisposable {
  readonly widget: Widget;
  readonly path: string;
  readonly isNotebook: boolean;
  readonly readOnly: boolean;
  readonly changed: ISignal<IDocumentAdapter, void>;
  sources(): IMarkdownSource[];
  sourceOfNode(node: Node): IMarkdownSource | null;
  transact(fn: () => void): void;
  save(): Promise<void>;
  reveal(source: IMarkdownSource): Promise<void>;
}

interface ISourceParts {
  readonly index: number;
  readonly isCell: boolean;
  readonly model: ITextModel;
  isAlive(): boolean;
  host(): HTMLElement | null;
  refresh(): void;
}

function textSource(parts: ISourceParts): IMarkdownSource {
  const { model, ...rest } = parts;
  return {
    ...rest,
    text: () => model.getSource(),
    apply: edits => model.transact(() => applyDescending(model, edits))
  };
}

abstract class AdapterBase {
  private readonly _changed = new Signal<this, void>(this);
  private _disposed = false;

  constructor(private readonly _trigger: IChangeSource) {
    _trigger.connect(this._emitChanged, this);
  }

  get changed(): ISignal<this, void> {
    return this._changed;
  }

  get isDisposed(): boolean {
    return this._disposed;
  }

  dispose(): void {
    if (this._disposed) {
      return;
    }
    this._disposed = true;
    this._trigger.disconnect(this._emitChanged, this);
    Signal.clearData(this);
  }

  private _emitChanged(): void {
    this._changed.emit();
  }
}

export class MarkdownFileAdapter
  extends AdapterBase
  implements IDocumentAdapter
{
  readonly isNotebook = false;

  constructor(readonly widget: MarkdownDocument) {
    super(widget.context.model.contentChanged);
  }

  get path(): string {
    return this.widget.context.path;
  }

  get readOnly(): boolean {
    return this.widget.context.model.readOnly;
  }

  sources(): IMarkdownSource[] {
    const source = this._source();
    return source ? [source] : [];
  }

  sourceOfNode(node: Node): IMarkdownSource | null {
    return this.widget.content.node.contains(node) ? this._source() : null;
  }

  transact(fn: () => void): void {
    fn();
  }

  save(): Promise<void> {
    return this.widget.context.save();
  }

  async reveal(): Promise<void> {
    this.widget.activate();
  }

  private _source(): IMarkdownSource | null {
    const model: unknown = this.widget.context.model.sharedModel;
    if (!isTextModel(model)) {
      return null;
    }
    return textSource({
      index: 0,
      isCell: false,
      model,
      isAlive: () => !this.widget.isDisposed,
      host: () => this.widget.content.renderer.node,
      refresh: () => this.widget.content.update()
    });
  }
}

function cellSource(cell: MarkdownCell, index: number): IMarkdownSource {
  return textSource({
    index,
    isCell: true,
    model: cell.model.sharedModel,
    isAlive: () => !cell.isDisposed,
    host: () =>
      cell.rendered
        ? cell.node.querySelector<HTMLElement>(MARKDOWN_OUTPUT_SELECTOR)
        : null,
    refresh: () => cell.update()
  });
}

export class NotebookAdapter extends AdapterBase implements IDocumentAdapter {
  readonly isNotebook = true;

  constructor(readonly widget: NotebookPanel) {
    super(widget.content.modelContentChanged);
  }

  get path(): string {
    return this.widget.context.path;
  }

  get readOnly(): boolean {
    return this.widget.context.model.readOnly;
  }

  sources(): IMarkdownSource[] {
    return this.widget.content.widgets.flatMap((cell, index) =>
      cell instanceof MarkdownCell ? [cellSource(cell, index)] : []
    );
  }

  sourceOfNode(node: Node): IMarkdownSource | null {
    const { widgets } = this.widget.content;
    const index = widgets.findIndex(cell => cell.node.contains(node));
    const cell = widgets[index];
    return cell instanceof MarkdownCell ? cellSource(cell, index) : null;
  }

  transact(fn: () => void): void {
    const shared = this.widget.content.model?.sharedModel;
    return shared ? shared.transact(fn) : fn();
  }

  save(): Promise<void> {
    return this.widget.context.save();
  }

  async reveal(source: IMarkdownSource): Promise<void> {
    const notebook = this.widget.content;
    const cell = notebook.widgets[source.index];
    if (!cell) {
      return;
    }
    notebook.activeCellIndex = source.index;
    await notebook.scrollToCell(cell, 'center');
  }
}
