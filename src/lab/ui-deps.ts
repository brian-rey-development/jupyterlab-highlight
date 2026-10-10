import type { IPaletteEntry } from '../core';
import type { IHighlightSettings } from './settings';

export interface IPaletteSource {
  palette(): readonly IPaletteEntry[];
}

export interface ISettingsSource {
  settings(): IHighlightSettings;
}
