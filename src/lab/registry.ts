import { DisposableDelegate, IDisposable } from '@lumino/disposable';
import { ISignal, Signal } from '@lumino/signaling';
import type { Widget } from '@lumino/widgets';
import { IPaletteEntry, sanitizePalette } from '../core';
import type {
  IHighlightChange,
  IHighlightColor,
  IHighlightInfo,
  IHighlightMenuAction,
  IHighlightRegistry,
  IHighlightSelection
} from '../tokens';
import { BUILTIN_RANK_LIMIT } from './constants';
import { listHighlights, touchedHighlights } from './listing';
import type { ICapture } from './selection';
import { DEFAULT_SETTINGS, IHighlightSettings } from './settings';
import type { IDocumentAdapter } from './sources';

const LOG_PREFIX = 'jupyterlab-highlight';

export interface IRegistryDeps {
  adapterOf(widget: Widget): IDocumentAdapter | null;
  liveCapture(): ICapture | null;
}

function samePalette(
  a: readonly IPaletteEntry[],
  b: readonly IPaletteEntry[]
): boolean {
  return (
    a.length === b.length &&
    a.every(
      (entry, i) =>
        entry.name === b[i].name &&
        entry.label === b[i].label &&
        entry.color === b[i].color &&
        entry.darkColor === b[i].darkColor &&
        entry.pattern === b[i].pattern
    )
  );
}

function effectiveRank(action: IHighlightMenuAction): number {
  return Math.max(action.rank ?? BUILTIN_RANK_LIMIT, BUILTIN_RANK_LIMIT);
}

function byRank(a: IHighlightMenuAction, b: IHighlightMenuAction): number {
  return effectiveRank(a) - effectiveRank(b);
}

function remove<T>(items: readonly T[], item: T): T[] {
  return items.filter(candidate => candidate !== item);
}

export class HighlightRegistry implements IHighlightRegistry, IDisposable {
  private readonly _paletteChanged = new Signal<
    IHighlightRegistry,
    readonly IHighlightColor[]
  >(this);
  private readonly _changed = new Signal<IHighlightRegistry, IHighlightChange>(
    this
  );
  private readonly _stateChanged = new Signal<this, void>(this);
  private _settings: IHighlightSettings;
  private _colors: readonly IHighlightColor[] = [];
  private _actions: readonly IHighlightMenuAction[] = [];
  private _capture: ICapture | null = null;
  private _disposed = false;

  constructor(
    private readonly _deps: IRegistryDeps,
    settings: IHighlightSettings = DEFAULT_SETTINGS
  ) {
    this._settings = settings;
  }

  get isDisposed(): boolean {
    return this._disposed;
  }

  get settings(): IHighlightSettings {
    return this._settings;
  }

  get palette(): readonly IHighlightColor[] {
    return [...this._settings.palette, ...this._colors];
  }

  get defaultColor(): string {
    return this._settings.defaultColor;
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

  get stateChanged(): ISignal<this, void> {
    return this._stateChanged;
  }

  get menuActions(): readonly IHighlightMenuAction[] {
    return [...this._actions].sort(byRank);
  }

  updateSettings(settings: IHighlightSettings): void {
    const previous = this._settings;
    this._settings = settings;
    const paletteMoved =
      !samePalette(previous.palette, settings.palette) ||
      previous.defaultColor !== settings.defaultColor;
    if (paletteMoved) {
      this._paletteChanged.emit(this.palette);
    }
    this._stateChanged.emit();
  }

  addColor(color: IHighlightColor): IDisposable {
    const [valid] = sanitizePalette([color]);
    const taken = this.palette.some(entry => entry.name === color.name);
    if (taken || valid.name !== color.name) {
      console.warn(
        `${LOG_PREFIX}: color "${color.name}" is invalid or already exists, ignoring it.`
      );
      return new DisposableDelegate(() => undefined);
    }
    this._colors = [...this._colors, valid];
    this._notifyPalette();
    return new DisposableDelegate(() => this._removeColor(valid));
  }

  addMenuAction(action: IHighlightMenuAction): IDisposable {
    this._actions = [...this._actions, action];
    this._stateChanged.emit();
    return new DisposableDelegate(() => {
      this._actions = remove(this._actions, action);
      this._stateChanged.emit();
    });
  }

  currentSelection(): IHighlightSelection | null {
    const capture = this.activeCapture();
    if (!capture) {
      return null;
    }
    return {
      path: capture.adapter.path,
      text: capture.text,
      highlights: touchedHighlights(
        capture.adapter.path,
        capture.segments,
        this.defaultColor
      )
    };
  }

  highlightsOf(widget: Widget): readonly IHighlightInfo[] {
    const adapter = this._deps.adapterOf(widget);
    return adapter ? listHighlights(adapter, this.defaultColor) : [];
  }

  emit(change: IHighlightChange): void {
    this._changed.emit(change);
  }

  setCapture(capture: ICapture | null): void {
    this._capture = capture;
  }

  releaseCapture(): void {
    this._capture = null;
  }

  activeCapture(): ICapture | null {
    return this._capture ?? this._deps.liveCapture();
  }

  dispose(): void {
    if (this._disposed) {
      return;
    }
    this._disposed = true;
    this._colors = [];
    this._actions = [];
    this._capture = null;
    Signal.clearData(this);
  }

  private _removeColor(color: IHighlightColor): void {
    if (this._disposed) {
      return;
    }
    this._colors = remove(this._colors, color);
    this._notifyPalette();
  }

  private _notifyPalette(): void {
    this._paletteChanged.emit(this.palette);
    this._stateChanged.emit();
  }
}
