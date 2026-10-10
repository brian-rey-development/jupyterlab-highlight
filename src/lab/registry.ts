import { DisposableDelegate, IDisposable } from '@lumino/disposable';
import { ISignal, Signal } from '@lumino/signaling';
import { IPaletteEntry, toPaletteEntry } from '../core';
import type {
  IHighlightChange,
  IHighlightColor,
  IHighlightMenuAction
} from '../tokens';
import { BUILTIN_RANK_LIMIT, EXTENSION_ID } from './constants';
import { DEFAULT_SETTINGS, IHighlightSettings } from './settings';

export interface IPaletteApi {
  readonly palette: readonly IHighlightColor[];
  readonly defaultColor: string;
  readonly paletteChanged: ISignal<IPaletteApi, readonly IHighlightColor[]>;
  readonly changed: ISignal<IPaletteApi, IHighlightChange>;
  addColor(color: IHighlightColor): IDisposable;
  addMenuAction(action: IHighlightMenuAction): IDisposable;
}

function inert(): IDisposable {
  return new DisposableDelegate(() => undefined);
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
  return Math.max(action.rank ?? BUILTIN_RANK_LIMIT, BUILTIN_RANK_LIMIT);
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

export class HighlightRegistry implements IPaletteApi, IDisposable {
  private readonly _paletteChanged = new Signal<
    IPaletteApi,
    readonly IHighlightColor[]
  >(this);
  private readonly _changed = new Signal<IPaletteApi, IHighlightChange>(this);
  private readonly _stateChanged = new Signal<this, void>(this);
  private _settings: IHighlightSettings;
  private _colors: readonly IEntry<IHighlightColor>[] = [];
  private _actions: readonly IEntry<IHighlightMenuAction>[] = [];
  private _disposed = false;

  constructor(settings: IHighlightSettings = DEFAULT_SETTINGS) {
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

  get paletteChanged(): ISignal<IPaletteApi, readonly IHighlightColor[]> {
    return this._paletteChanged;
  }

  get changed(): ISignal<IPaletteApi, IHighlightChange> {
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
    this._warnNewlyShadowed(previous, settings);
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
    if (this._disposed || !valid || taken) {
      console.warn(
        `${EXTENSION_ID}: color "${color?.name}" is invalid, already exists or the extension was disposed, ignoring it.`
      );
      return inert();
    }
    const entry = { value: valid };
    this._colors = [...this._colors, entry];
    this._notifyPalette();
    return new DisposableDelegate(() => this._removeColor(entry));
  }

  addMenuAction(action: IHighlightMenuAction): IDisposable {
    if (this._disposed) {
      return inert();
    }
    const entry = { value: action };
    this._actions = [...this._actions, entry];
    this._stateChanged.emit();
    return new DisposableDelegate(() => this._removeAction(entry));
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

  private _warnNewlyShadowed(
    previous: IHighlightSettings,
    settings: IHighlightSettings
  ): void {
    const hidden = new Set(
      shadowed(previous, this._colors).map(color => color.name)
    );
    shadowed(settings, this._colors)
      .filter(color => !hidden.has(color.name))
      .forEach(color =>
        console.warn(
          `${EXTENSION_ID}: color "${color.name}" is now defined in the settings, the runtime color is hidden.`
        )
      );
  }

  private _removeAction(entry: IEntry<IHighlightMenuAction>): void {
    if (this._disposed || !this._actions.includes(entry)) {
      return;
    }
    this._actions = without(this._actions, entry);
    this._stateChanged.emit();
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
