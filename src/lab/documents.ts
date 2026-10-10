import { IDisposable } from '@lumino/disposable';
import { ISignal, Signal } from '@lumino/signaling';
import type { Widget } from '@lumino/widgets';
import type { IDocumentAdapter } from './sources';

interface IEntry {
  readonly adapter: IDocumentAdapter;
  readonly owned: readonly IDisposable[];
}

/** Adapters of the markdown documents and notebooks the extension serves. */
export class TrackedDocuments implements IDisposable {
  private readonly _entries = new Map<Widget, IEntry>();
  private readonly _added = new Signal<this, IDocumentAdapter>(this);
  private readonly _removed = new Signal<this, IDocumentAdapter>(this);
  private _recent: IDocumentAdapter | null = null;
  private _disposed = false;

  constructor(private readonly _currentWidget: () => Widget | null) {}

  get isDisposed(): boolean {
    return this._disposed;
  }

  get added(): ISignal<this, IDocumentAdapter> {
    return this._added;
  }

  get removed(): ISignal<this, IDocumentAdapter> {
    return this._removed;
  }

  add(adapter: IDocumentAdapter, ...owned: IDisposable[]): void {
    const { widget } = adapter;
    if (this._disposed || this._entries.has(widget)) {
      owned.forEach(item => item.dispose());
      adapter.dispose();
      return;
    }
    this._entries.set(widget, { adapter, owned });
    widget.disposed.connect(this._onDisposed, this);
    this._added.emit(adapter);
  }

  adapterOf(widget: Widget): IDocumentAdapter | null {
    return this._entries.get(widget)?.adapter ?? null;
  }

  adapters(): IDocumentAdapter[] {
    return Array.from(this._entries.values(), entry => entry.adapter);
  }

  current(): IDocumentAdapter | null {
    const widget = this._currentWidget();
    const adapter = widget ? this.adapterOf(widget) : null;
    this._recent = adapter ?? this._recent;
    return this._recent;
  }

  dispose(): void {
    if (this._disposed) {
      return;
    }
    this._disposed = true;
    Signal.disconnectReceiver(this);
    Array.from(this._entries.keys()).forEach(widget => this._release(widget));
    Signal.clearData(this);
  }

  private _onDisposed(widget: Widget): void {
    this._release(widget);
  }

  private _release(widget: Widget): void {
    const entry = this._entries.get(widget);
    if (!entry) {
      return;
    }
    this._entries.delete(widget);
    this._recent = this._recent === entry.adapter ? null : this._recent;
    this._removed.emit(entry.adapter);
    entry.owned.forEach(item => item.dispose());
    entry.adapter.dispose();
  }
}
