import type { TranslationBundle } from '@jupyterlab/translation';
import type { ISignal } from '@lumino/signaling';
import type { IPaletteEntry } from '../core';
import type { HighlightActions } from './actions';
import type { IExporter } from './export';
import type { RenderedHosts } from './hosts';
import type { IPaletteSource, ISettingsSource } from './settings';
import type { IDocumentAdapter } from './sources';

export interface IPanelDeps extends IPaletteSource, ISettingsSource {
  readonly actions: HighlightActions;
  readonly hosts: RenderedHosts;
  readonly trans: TranslationBundle;
  readonly paletteChanged: ISignal<unknown, readonly IPaletteEntry[]>;
  readonly exporter: IExporter;
}

export interface IListProps {
  readonly deps: IPanelDeps;
  readonly adapter: IDocumentAdapter;
  onRemoved(): void;
}
