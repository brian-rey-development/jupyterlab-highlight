import type { TranslationBundle } from '@jupyterlab/translation';
import type { ISignal } from '@lumino/signaling';
import type { IPaletteEntry } from '../core';
import type { HighlightActions } from './actions';
import type { IExporter } from './export';
import type { RenderedHosts } from './renderer';
import type { IPaletteSource, ISettingsSource } from './ui-deps';

export interface IPanelDeps extends IPaletteSource, ISettingsSource {
  readonly actions: HighlightActions;
  readonly hosts: RenderedHosts;
  readonly trans: TranslationBundle;
  readonly paletteChanged: ISignal<unknown, readonly IPaletteEntry[]>;
  readonly exporter: IExporter;
}
