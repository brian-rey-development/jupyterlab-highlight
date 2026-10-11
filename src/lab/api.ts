import type { IDisposable } from '@lumino/disposable';
import { ISignal, Signal } from '@lumino/signaling';
import type { Widget } from '@lumino/widgets';
import type {
  IHighlightChange,
  IHighlightColor,
  IHighlightInfo,
  IHighlightMenuAction,
  IHighlightRegistry,
  IHighlightSelection
} from '../tokens';
import type { RenderedHosts } from './hosts';
import { listHighlights, touchedHighlights } from './listing';
import type { IPaletteApi } from './registry';
import { safely } from './safely';
import type { ICapture } from './selection';
import type { IDocumentAdapter } from './sources';

export interface IApiDeps {
  readonly registry: IPaletteApi;
  readonly hosts: RenderedHosts;
  adapterOf(widget: Widget): IDocumentAdapter | null;
  activeCapture(): ICapture | null;
}

export class HighlightApi implements IHighlightRegistry, IDisposable {
  private readonly _paletteChanged = new Signal<
    IHighlightRegistry,
    readonly IHighlightColor[]
  >(this);
  private readonly _changed = new Signal<IHighlightRegistry, IHighlightChange>(
    this
  );
  private _disposed = false;

  constructor(private readonly _deps: Readonly<IApiDeps>) {
    const { registry } = _deps;
    registry.paletteChanged.connect(this._onPalette, this);
    registry.changed.connect(this._onChanged, this);
  }

  get isDisposed(): boolean {
    return this._disposed;
  }

  get palette(): readonly IHighlightColor[] {
    return this._deps.registry.palette;
  }

  get defaultColor(): string {
    return this._deps.registry.defaultColor;
  }

  get paletteChanged(): ISignal<
    IHighlightRegistry,
    readonly IHighlightColor[]
  > {
    return this._paletteChanged;
  }

  get changed(): ISignal<IHighlightRegistry, IHighlightChange> {
    return this._changed;
  }

  addColor(color: IHighlightColor): IDisposable {
    return this._deps.registry.addColor(color);
  }

  addMenuAction(action: IHighlightMenuAction): IDisposable {
    return this._deps.registry.addMenuAction(action);
  }

  currentSelection(): IHighlightSelection | null {
    return safely(() => this._selection(), null);
  }

  highlightsOf(widget: Widget): readonly IHighlightInfo[] {
    return safely(() => this._highlightsOf(widget), []);
  }

  dispose(): void {
    if (this._disposed) {
      return;
    }
    this._disposed = true;
    Signal.clearData(this);
  }

  private _selection(): IHighlightSelection | null {
    const capture = this._deps.activeCapture();
    if (!capture) {
      return null;
    }
    const { path } = capture.adapter;
    return {
      path,
      text: capture.text,
      highlights: touchedHighlights(path, capture.segments, this.defaultColor)
    };
  }

  private _highlightsOf(widget: Widget): readonly IHighlightInfo[] {
    const adapter = this._deps.adapterOf(widget);
    const { hosts } = this._deps;
    return adapter ? listHighlights(adapter, this.defaultColor, hosts) : [];
  }

  private _onPalette(_: unknown, palette: readonly IHighlightColor[]): void {
    this._paletteChanged.emit(palette);
  }

  private _onChanged(_: unknown, change: IHighlightChange): void {
    this._changed.emit(change);
  }
}
