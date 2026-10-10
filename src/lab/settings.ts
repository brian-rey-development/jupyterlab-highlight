import type { ISettingRegistry } from '@jupyterlab/settingregistry';
import type { ReadonlyPartialJSONObject } from '@lumino/coreutils';
import {
  DEFAULT_COLOR,
  DEFAULT_NOTE_LABEL_PREFIX,
  DEFAULT_PALETTE,
  IPaletteEntry,
  isNoteLabel,
  resolveDefaultColor,
  sanitizePalette
} from '../core';

export interface ISettingsSource {
  settings(): IHighlightSettings;
}

export interface IPaletteSource {
  palette(): readonly IPaletteEntry[];
}

export interface IHighlightSettings {
  readonly palette: readonly IPaletteEntry[];
  readonly defaultColor: string;
  readonly notePrefix: string;
  readonly saveAfterEdit: boolean;
  readonly confirmRemoveWithNote: boolean;
  readonly contextMenu: boolean;
  readonly tooltipDelay: number;
}

const DEFAULT_TOOLTIP_DELAY_MS = 300;
const MAX_TOOLTIP_DELAY_MS = 5000;

export const DEFAULT_SETTINGS: IHighlightSettings = {
  palette: DEFAULT_PALETTE,
  defaultColor: DEFAULT_COLOR,
  notePrefix: DEFAULT_NOTE_LABEL_PREFIX,
  saveAfterEdit: true,
  confirmRemoveWithNote: true,
  contextMenu: true,
  tooltipDelay: DEFAULT_TOOLTIP_DELAY_MS
};

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function delay(value: unknown): number {
  const valid =
    typeof value === 'number' && value >= 0 && value <= MAX_TOOLTIP_DELAY_MS;
  return valid ? value : DEFAULT_TOOLTIP_DELAY_MS;
}

function prefix(value: unknown): string {
  return typeof value === 'string' && isNoteLabel(`${value}1`)
    ? value
    : DEFAULT_NOTE_LABEL_PREFIX;
}

function flags(raw: ReadonlyPartialJSONObject) {
  return {
    saveAfterEdit: bool(raw.saveAfterEdit, DEFAULT_SETTINGS.saveAfterEdit),
    confirmRemoveWithNote: bool(
      raw.confirmRemoveWithNote,
      DEFAULT_SETTINGS.confirmRemoveWithNote
    ),
    contextMenu: bool(raw.contextMenu, DEFAULT_SETTINGS.contextMenu)
  };
}

export function readSettings(
  settings: Pick<ISettingRegistry.ISettings, 'composite'> | null
): IHighlightSettings {
  if (!settings) {
    return DEFAULT_SETTINGS;
  }
  const raw = settings.composite;
  const palette = sanitizePalette(raw.palette);
  return {
    palette,
    defaultColor: resolveDefaultColor(palette, raw.defaultColor),
    notePrefix: prefix(raw.notePrefix),
    tooltipDelay: delay(raw.tooltipDelay),
    ...flags(raw)
  };
}
