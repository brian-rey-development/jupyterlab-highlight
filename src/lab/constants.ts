export const EXTENSION_ID = 'jupyterlab-highlight';
export const PLUGIN_ID = `${EXTENSION_ID}:plugin`;
export const PANEL_PLUGIN_ID = `${EXTENSION_ID}:panel`;
export const TRANSLATION_DOMAIN = 'jupyterlab_highlight';
export const MARKDOWN_MIME = 'text/markdown';

export const CommandIds = {
  highlight: `${EXTENSION_ID}:highlight`,
  addNote: `${EXTENSION_ID}:add-note`,
  remove: `${EXTENSION_ID}:remove`,
  togglePanel: `${EXTENSION_ID}:toggle-panel`,
  exportClipboard: `${EXTENSION_ID}:export-clipboard`,
  exportFile: `${EXTENSION_ID}:export-file`
} as const;

export const Classes = {
  mark: 'jp-hl',
  interactive: 'jp-hl-interactive',
  unknownColor: 'jp-hl-unknown',
  flash: 'jp-hl-flash',
  swatch: 'jp-hl-swatch',
  swatchPrefix: 'jp-hl-swatch-',
  popover: 'jp-hl-Popover',
  tooltip: 'jp-hl-Tooltip',
  panel: 'jp-hl-Panel',
  rendered: 'jp-RenderedMarkdown'
} as const;

export const PANEL_ID = 'jp-hl-panel';
export const STYLE_ELEMENT_ID = 'jp-hl-palette-style';
export const MENU_RANK = 0;
export const BUILTIN_RANK_LIMIT = 100;
export const FLASH_DURATION_MS = 1200;
export const PANEL_REFRESH_MS = 250;
