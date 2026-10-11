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
  attention: 'jp-hl-attention',
  swatch: 'jp-hl-swatch',
  swatchPrefix: 'jp-hl-swatch-',
  rendered: 'jp-RenderedMarkdown',
  popover: 'jp-hl-Popover',
  popoverField: 'jp-hl-Popover-field',
  popoverSwatches: 'jp-hl-Popover-swatches',
  popoverSwatch: 'jp-hl-Popover-swatch',
  popoverActions: 'jp-hl-Popover-actions',
  popoverConfirm: 'jp-hl-Popover-confirm',
  popoverPrimary: 'jp-hl-Popover-primary',
  popoverDanger: 'jp-hl-Popover-danger',
  tooltipRoot: 'jp-hl-Tooltip',
  tooltipBody: 'jp-hl-Tooltip-body',
  panel: 'jp-hl-Panel',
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
  panelSection: 'jp-hl-Panel-section',
  panelLinks: 'jp-hl-Panel-links',
  panelBadge: 'jp-hl-Panel-badge',
  panelDocument: 'jp-hl-Panel-document',
  popoverSwatchLabel: 'jp-hl-Popover-swatchLabel',
  popoverColors: 'jp-hl-Popover-colors',
  popoverNotice: 'jp-hl-Popover-notice',
  popoverLinks: 'jp-hl-Popover-links',
  popoverStatus: 'jp-hl-Popover-status'
} as const;

export const MARK_SELECTOR = `mark.${Classes.mark}`;
export const RENDERED_SELECTOR = `.${Classes.rendered}`;

export const KEYS = {
  escape: 'Escape',
  enter: 'Enter',
  space: ' ',
  arrowLeft: 'ArrowLeft',
  arrowRight: 'ArrowRight',
  arrowUp: 'ArrowUp',
  arrowDown: 'ArrowDown'
} as const;

export const PANEL_ID = 'jp-hl-panel';
export const STYLE_ID_PREFIX = 'jp-hl-palette-style-';
export const MENU_RANK = 0;
export const BUILTIN_RANK_LIMIT = 100;
export const NOTE_FIELD_ROWS = 4;
export const NOTIFICATION_MS = 6000;
export const FLASH_DURATION_MS = 1200;
export const ATTENTION_DURATION_MS = 600;
export const PANEL_REFRESH_MS = 250;
export const TOOLTIP_GRACE_MS = 200;
export const REFOCUS_WINDOW_MS = 1500;
export const REFOCUS_SAME_OFFSETS: readonly number[] = [0];
export const REFOCUS_AFTER_REMOVE_OFFSETS: readonly number[] = [0, -1];
export const EDGE_KEYS = { home: 'Home', end: 'End' } as const;
export const SEGMENT_CACHE_MAX_ENTRIES = 2048;
export const SEGMENT_CACHE_MAX_CHARS = 1_000_000;
export const MAX_SKIPPED_LISTED = 8;
export const MAX_ORPHAN_NAME_CHARS = 40;
