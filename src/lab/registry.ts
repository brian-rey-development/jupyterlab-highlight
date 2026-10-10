import { DisposableDelegate, IDisposable } from '@lumino/disposable';
import { ISignal, Signal } from '@lumino/signaling';
import type { Widget } from '@lumino/widgets';
import { IPaletteEntry, toPaletteEntry } from '../core';
import type {
  IHighlightChange,
  IHighlightColor,
  IHighlightInfo,
  IHighlightMenuAction,
  IHighlightRegistry,
  IHighlightSelection
} from '../tokens';
import { listHighlights, touchedHighlights } from './listing';
import type { ICapture } from './selection';
import { DEFAULT_SETTINGS, IHighlightSettings } from './settings';
import type { IDocumentAdapter } from './sources';

const LOG_PREFIX = 'jupyterlab-highlight';
const FIRST_EXTERNAL_RANK = 100;

export interface IRegistryDeps {
  adapterOf(widget: Widget): IDocumentAdapter | null;
  activeCapture(): ICapture | null;
}

interface IEntry<T> {
  readonly value: T;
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
  return Math.max(action.rank ?? FIRST_EXTERNAL_RANK, FIRST_EXTERNAL_RANK);
}

function byRank(
  a: IEntry<IHighlightMenuAction>,
  b: IEntry<IHighlightMenuAction>
): number {
  return effectiveRank(a.value) - effectiveRank(b.value);
}

function without<T>(entries: readonly T[], entry: T): T[] {
  return entries.filter(candidate => candidate !== entry);
}

function shadowed(
  settings: IHighlightSettings,
  entries: readonly IEntry<IHighlightColor>[]
): IHighlightColor[] {
  const taken = new Set(settings.palette.map(entry => entry.name));
  return entries.map(e => e.value).filter(color => taken.has(color.name));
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
  private _colors: readonly IEntry<IHighlightColor>[] = [];
  private _actions: readonly IEntry<IHighlightMenuAction>[] = [];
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
    const hidden = new Set(
      shadowed(this._settings, this._colors).map(color => color.name)
    );
    const runtime = this._colors
      .map(entry => entry.value)
      .filter(color => !hidden.has(color.name));
    return [...this._settings.palette, ...runtime];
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
    return [...this._actions].sort(byRank).map(entry => entry.value);
  }

  updateSettings(settings: IHighlightSettings): void {
    const before = this.palette;
    const previous = this._settings;
    this._settings = settings;
    shadowed(settings, this._colors).forEach(color =>
      console.warn(
        `${LOG_PREFIX}: color "${color.name}" is now defined in the settings, the runtime color is hidden.`
      )
    );
    const paletteMoved =
      !samePalette(before, this.palette) ||
      previous.defaultColor !== settings.defaultColor;
    if (paletteMoved) {
      this._paletteChanged.emit(this.palette);
    }
    this._stateChanged.emit();
  }

  addColor(color: IHighlightColor): IDisposable {
    const valid = toPaletteEntry(color);
    const taken = valid && this.palette.some(e => e.name === valid.name);
    if (!valid || taken) {
      console.warn(
        `${LOG_PREFIX}: color "${color?.name}" is invalid or already exists, ignoring it.`
      );
      return new DisposableDelegate(() => undefined);
    }
    const entry = { value: valid };
    this._colors = [...this._colors, entry];
    this._notifyPalette();
    return new DisposableDelegate(() => this._removeColor(entry));
  }

  addMenuAction(action: IHighlightMenuAction): IDisposable {
    const entry = { value: action };
    this._actions = [...this._actions, entry];
    this._stateChanged.emit();
    return new DisposableDelegate(() => {
      this._actions = without(this._actions, entry);
      this._stateChanged.emit();
    });
  }

  currentSelection(): IHighlightSelection | null {
    const capture = this._deps.activeCapture();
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

  dispose(): void {
    if (this._disposed) {
      return;
    }
    this._disposed = true;
    this._colors = [];
    this._actions = [];
    Signal.clearData(this);
  }

  private _removeColor(entry: IEntry<IHighlightColor>): void {
    if (this._disposed || !this._colors.includes(entry)) {
      return;
    }
    this._colors = without(this._colors, entry);
    this._notifyPalette();
  }

  private _notifyPalette(): void {
    this._paletteChanged.emit(this.palette);
    this._stateChanged.emit();
  }
}
