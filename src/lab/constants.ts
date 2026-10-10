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
  flash: 'jp-hl-flash',
  swatch: 'jp-hl-swatch',
  swatchPrefix: 'jp-hl-swatch-',
  popover: 'jp-hl-Popover',
  tooltipRoot: 'jp-hl-Tooltip',
  panel: 'jp-hl-Panel',
  rendered: 'jp-RenderedMarkdown',
  popoverField: 'jp-hl-Popover-field',
  popoverSwatches: 'jp-hl-Popover-swatches',
  popoverActions: 'jp-hl-Popover-actions',
  popoverPrimary: 'jp-hl-Popover-primary',
  popoverDanger: 'jp-hl-Popover-danger',
  tooltipBody: 'jp-hl-Tooltip-body',
  panelHeader: 'jp-hl-Panel-header',
  panelFilters: 'jp-hl-Panel-filters',
  panelChip: 'jp-hl-Panel-chip',
  panelList: 'jp-hl-Panel-list',
  panelItem: 'jp-hl-Panel-item',
  panelText: 'jp-hl-Panel-text',
  panelMeta: 'jp-hl-Panel-meta',
  panelNote: 'jp-hl-Panel-note',
  panelEditor: 'jp-hl-Panel-editor',
  panelButtons: 'jp-hl-Panel-buttons',
  panelEmpty: 'jp-hl-Panel-empty',
  panelSection: 'jp-hl-Panel-section'
} as const;

export const PANEL_ID = 'jp-hl-panel';
export const STYLE_ELEMENT_ID = 'jp-hl-palette-style';
export const MENU_RANK = 0;
export const BUILTIN_RANK_LIMIT = 100;
export const FLASH_DURATION_MS = 1200;
export const PANEL_REFRESH_MS = 250;
