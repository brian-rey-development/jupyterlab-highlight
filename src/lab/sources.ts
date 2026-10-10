import type { IDisposable } from '@lumino/disposable';
import type { ISignal } from '@lumino/signaling';
import type { Widget } from '@lumino/widgets';
import type { IEdit } from '../core';

export interface IMarkdownSource {
  /** 0 for a file, the cell index for a notebook. */
  readonly index: number;
  readonly isCell: boolean;
  text(): string;
  /** False once the file or cell behind this source is gone. */
  isAlive(): boolean;
  /** False for locked cells, which must not be rewritten. */
  isEditable(): boolean;
  /** The rendered markdown element, or null while not rendered. */
  host(): HTMLElement | null;
  /** Apply edits against `text()` in one undoable transaction. */
  apply(edits: readonly IEdit[]): void;
  /** Re-render now instead of waiting for the debounce. */
  refresh(): void;
}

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
