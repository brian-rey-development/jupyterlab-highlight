import { Signal } from '@lumino/signaling';
import { Widget } from '@lumino/widgets';
import { applyEdits, IEdit } from '../../core';
import type { IDocumentAdapter, IMarkdownSource } from '../sources';

export interface IFakeSource extends IMarkdownSource {
  value: string;
  alive: boolean;
  editable: boolean;
  readonly applied: (readonly IEdit[])[];
}

export interface IFakeAdapterOptions {
  readonly path?: string;
  readonly isNotebook?: boolean;
  readonly readOnly?: boolean;
  readonly save?: () => Promise<void>;
}

function applyFake(source: IFakeSource, edits: readonly IEdit[]): void {
  source.applied.push(edits);
  source.value = applyEdits(source.value, [...edits]);
}

export function fakeSource(
  text: string,
  index = 0,
  isCell = false
): IFakeSource {
  const source: IFakeSource = {
    value: text,
    alive: true,
    editable: true,
    applied: [],
    index,
    isCell,
    text: () => source.value,
    isAlive: () => source.alive,
    isEditable: () => source.editable,
    host: () => null,
    apply: edits => applyFake(source, edits),
    refresh: () => undefined
  };
  return source;
}

class FakeAdapter implements IDocumentAdapter {
  disposed = false;
  saves = 0;
  readonly widget = new Widget();
  readonly path: string;
  readonly isNotebook: boolean;
  readOnly: boolean;
  readonly changed: Signal<IDocumentAdapter, void> = new Signal(this);

  constructor(
    private readonly _sources: IMarkdownSource[],
    private readonly _options: IFakeAdapterOptions
  ) {
    this.path = _options.path ?? 'notes/doc.md';
    this.isNotebook = _options.isNotebook ?? false;
    this.readOnly = _options.readOnly ?? false;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  sources(): IMarkdownSource[] {
    return this._sources;
  }

  sourceOfNode(node: Node): IMarkdownSource | null {
    return this._sources.find(s => s.host()?.contains(node)) ?? null;
  }

  transact(fn: () => void): void {
    fn();
  }

  async save(): Promise<void> {
    this.saves += 1;
    await this._options.save?.();
  }

  async reveal(): Promise<void> {
    return undefined;
  }

  dispose(): void {
    this.disposed = true;
  }
}

export function fakeAdapter(
  sources: IMarkdownSource[],
  options: IFakeAdapterOptions = {}
): FakeAdapter {
  return new FakeAdapter(sources, options);
}
