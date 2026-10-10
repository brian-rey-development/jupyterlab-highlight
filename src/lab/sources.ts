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

function isTextModel(value: unknown): value is ITextModel {
  return (
    typeof value === 'object' &&
    value !== null &&
    'getSource' in value &&
    'updateSource' in value &&
    'transact' in value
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
  readonly changed: ISignal<IDocumentAdapter, void>;
  sources(): IMarkdownSource[];
  sourceOfNode(node: Node): IMarkdownSource | null;
  transact(fn: () => void): void;
  save(): Promise<void>;
  reveal(source: IMarkdownSource): Promise<void>;
}

abstract class AdapterBase implements IDocumentAdapter {
  protected readonly _changed = new Signal<IDocumentAdapter, void>(this);
  private _disposed = false;

  abstract readonly widget: Widget;
  abstract readonly path: string;
  abstract readonly isNotebook: boolean;
  abstract sources(): IMarkdownSource[];
  abstract sourceOfNode(node: Node): IMarkdownSource | null;
  abstract transact(fn: () => void): void;
  abstract save(): Promise<void>;
  abstract reveal(source: IMarkdownSource): Promise<void>;

  get changed(): ISignal<IDocumentAdapter, void> {
    return this._changed;
  }

  get isDisposed(): boolean {
    return this._disposed;
  }

  protected emitChanged(): void {
    this._changed.emit();
  }

  dispose(): void {
    if (this._disposed) {
      return;
    }
    this._disposed = true;
    Signal.clearData(this);
  }
}

export class MarkdownFileAdapter extends AdapterBase {
  readonly isNotebook = false;

  constructor(readonly widget: MarkdownDocument) {
    super();
    widget.context.model.contentChanged.connect(this.emitChanged, this);
  }

  get path(): string {
    return this.widget.context.path;
  }

  private get _model(): ITextModel | null {
    const model: unknown = this.widget.context.model.sharedModel;
    return isTextModel(model) ? model : null;
  }

  sources(): IMarkdownSource[] {
    const model = this._model;
    if (!model) {
      return [];
    }
    return [
      {
        index: 0,
        isCell: false,
        text: () => model.getSource(),
        host: () => this.widget.content.renderer.node,
        apply: edits => model.transact(() => applyDescending(model, edits)),
        refresh: () => this.widget.content.update()
      }
    ];
  }

  sourceOfNode(node: Node): IMarkdownSource | null {
    return this.widget.content.node.contains(node)
      ? (this.sources()[0] ?? null)
      : null;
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

  dispose(): void {
    if (!this.isDisposed) {
      this.widget.context.model.contentChanged.disconnect(
        this.emitChanged,
        this
      );
    }
    super.dispose();
  }
}

function cellSource(cell: MarkdownCell, index: number): IMarkdownSource | null {
  const model: unknown = cell.model.sharedModel;
  if (!isTextModel(model)) {
    return null;
  }
  return {
    index,
    isCell: true,
    text: () => model.getSource(),
    host: () =>
      cell.rendered
        ? cell.node.querySelector<HTMLElement>(MARKDOWN_OUTPUT_SELECTOR)
        : null,
    apply: edits => model.transact(() => applyDescending(model, edits)),
    refresh: () => cell.update()
  };
}

export class NotebookAdapter extends AdapterBase {
  readonly isNotebook = true;

  constructor(readonly widget: NotebookPanel) {
    super();
    widget.content.modelContentChanged.connect(this.emitChanged, this);
  }

  get path(): string {
    return this.widget.context.path;
  }

  sources(): IMarkdownSource[] {
    return this.widget.content.widgets.flatMap((cell, index) => {
      const source =
        cell instanceof MarkdownCell ? cellSource(cell, index) : null;
      return source ? [source] : [];
    });
  }

  sourceOfNode(node: Node): IMarkdownSource | null {
    const index = this.widget.content.widgets.findIndex(cell =>
      cell.node.contains(node)
    );
    return this.sources().find(source => source.index === index) ?? null;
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

  dispose(): void {
    if (!this.isDisposed) {
      this.widget.content.modelContentChanged.disconnect(
        this.emitChanged,
        this
      );
    }
    super.dispose();
  }
}
