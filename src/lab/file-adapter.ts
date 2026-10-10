import type { Widget } from '@lumino/widgets';
import { AdapterBase, IChangeSource } from './adapter-base';
import type { IDocumentAdapter, IMarkdownSource } from './sources';
import { isTextModel, textSource } from './text-source';

/** What the adapter reads of a `MarkdownDocument`. */
export interface IMarkdownDocument extends Widget {
  readonly context: {
    readonly path: string;
    save(): Promise<void>;
    readonly model: {
      readonly readOnly: boolean;
      readonly contentChanged: IChangeSource;
      readonly sharedModel: unknown;
    };
  };
  readonly content: {
    readonly node: HTMLElement;
    readonly renderer: { readonly node: HTMLElement };
    update(): void;
  };
  activate(): void;
}

export class MarkdownFileAdapter
  extends AdapterBase
  implements IDocumentAdapter
{
  readonly isNotebook = false;

  constructor(readonly widget: IMarkdownDocument) {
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
    const model = this.widget.context.model.sharedModel;
    if (!isTextModel(model)) {
      return null;
    }
    return textSource({
      index: 0,
      isCell: false,
      model,
      isAlive: () => !this.widget.isDisposed,
      isEditable: () => true,
      host: () => this.widget.content.renderer.node,
      refresh: () => this.widget.content.update()
    });
  }
}
