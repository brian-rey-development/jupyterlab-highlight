import { Signal } from '@lumino/signaling';
import { Widget } from '@lumino/widgets';
import type { IEdit } from '../../core';
import type { IDocumentAdapter, IMarkdownSource } from '../sources';
import { ITextModel, textSource } from '../text-source';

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

function memoryModel(state: { value: string; editable: boolean }): ITextModel {
  return {
    getSource: () => state.value,
    updateSource: (start, end, value = '') => {
      if (!state.editable) {
        throw new Error('the source is not editable');
      }
      state.value =
        state.value.slice(0, start) + value + state.value.slice(end);
    },
    transact: fn => fn()
  };
}

export function fakeSource(
  text: string,
  index = 0,
  isCell = false
): IFakeSource {
  const state = { value: text, alive: true, editable: true };
  const applied: (readonly IEdit[])[] = [];
  const real = textSource({
    index,
    isCell,
    model: memoryModel(state),
    isAlive: () => state.alive,
    isEditable: () => state.editable,
    host: () => null,
    refresh: () => undefined
  });
  return {
    ...real,
    applied,
    apply: edits => {
      applied.push(edits);
      real.apply(edits);
    },
    get value() {
      return state.value;
    },
    set value(next: string) {
      state.value = next;
    },
    get alive() {
      return state.alive;
    },
    set alive(next: boolean) {
      state.alive = next;
    },
    get editable() {
      return state.editable;
    },
    set editable(next: boolean) {
      state.editable = next;
    }
  };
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
    if (this.isNotebook) {
      return this._sources.find(s => s.host()?.contains(node)) ?? null;
    }
    const inside = this.widget.node.contains(node);
    const hosted = this._sources.find(s => s.host()?.contains(node));
    return hosted ?? (inside ? (this._sources[0] ?? null) : null);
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
