import { MarkdownCell } from '@jupyterlab/cells';
import type { Widget } from '@lumino/widgets';
import { AdapterBase, IChangeSource } from './adapter-base';
import type { IDocumentAdapter, IMarkdownSource } from './sources';
import { textSource } from './text-source';

const MARKDOWN_OUTPUT_SELECTOR = '.jp-MarkdownOutput';
const EDITABLE_KEY = 'editable';

function isEditable(cell: MarkdownCell): boolean {
  const locked = cell.model.sharedModel.getMetadata(EDITABLE_KEY) === false;
  return !cell.readOnly && !locked;
}

function cellSource(cell: MarkdownCell, index: number): IMarkdownSource {
  return textSource({
    index,
    isCell: true,
    model: cell.model.sharedModel,
    isAlive: () => !cell.isDisposed,
    isEditable: () => isEditable(cell),
    host: () =>
      cell.rendered
        ? cell.node.querySelector<HTMLElement>(MARKDOWN_OUTPUT_SELECTOR)
        : null,
    refresh: () => cell.update()
  });
}

/** What the adapter reads of a `NotebookPanel`. */
export interface INotebookPanel extends Widget {
  readonly context: {
    readonly path: string;
    save(): Promise<void>;
    readonly model: { readonly readOnly: boolean };
  };
  readonly content: {
    readonly widgets: readonly Widget[];
    readonly modelContentChanged: IChangeSource;
    readonly model: {
      readonly sharedModel: { transact(fn: () => void): void };
    } | null;
    activeCellIndex: number;
    scrollToCell(cell: Widget, align: 'center'): Promise<void>;
  };
}

export class NotebookAdapter extends AdapterBase implements IDocumentAdapter {
  readonly isNotebook = true;

  constructor(readonly widget: INotebookPanel) {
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
