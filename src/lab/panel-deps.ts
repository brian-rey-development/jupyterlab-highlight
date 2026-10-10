import type { TranslationBundle } from '@jupyterlab/translation';
import type { ISignal } from '@lumino/signaling';
import type { IPaletteEntry } from '../core';
import type { HighlightActions } from './actions';
import type { IExporter } from './export';
import type { RenderedHosts } from './renderer';
import type { IHighlightSettings } from './settings';

export interface IPanelDeps {
  actions: HighlightActions;
  hosts: RenderedHosts;
  trans: TranslationBundle;
  settings(): IHighlightSettings;
  palette(): readonly IPaletteEntry[];
  paletteChanged: ISignal<unknown, readonly IPaletteEntry[]>;
  exporter: IExporter;
}
