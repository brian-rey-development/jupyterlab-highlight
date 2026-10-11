import {
  Classes,
  CommandIds,
  PANEL_ID as EXTENSION_PANEL_ID
} from '../../src/lab/constants';

export const STATELESS =
  '1. **It is stateless.** Each call is independent. The model carries nothing from one request to the next.\n2. **It is bounded.** The context window is finite.\n';
export const CONTEXT =
  "Because the model's knowledge is frozen and its input bounded, you need **context**, a deliberate process for putting the right information in front of it.\n";
export const BOOK =
  "Chip Huyen's book *AI Engineering* (2025) gave it a fuller treatment.\n";

export const SAMPLE_BLOCKS: readonly string[] = [STATELESS, CONTEXT, BOOK];
export const BLOCK_SEPARATOR = '\n';
export const SAMPLE = SAMPLE_BLOCKS.join(BLOCK_SEPARATOR);

export const NOTE = 'It keeps no memory between calls.';

export const COLOR_LABELS = {
  keyIdea: 'Key idea',
  definition: 'Definition',
  example: 'Example',
  confusing: 'Confusing',
  toReview: 'To review'
} as const;

export const MENU_LABELS = {
  addNote: 'Add Note',
  removeHighlight: 'Remove Highlight'
} as const;

export const COMMAND_IDS = {
  togglePanel: CommandIds.togglePanel,
  exportClipboard: CommandIds.exportClipboard,
  markdownViewerOpen: 'markdownviewer:open',
  docmanagerOpen: 'docmanager:open',
  docmanagerSave: 'docmanager:save'
} as const;

export const CLASS_NAMES = {
  mark: Classes.mark,
  hasNote: 'jp-hl-has-note',
  flash: Classes.flash,
  popover: Classes.popover,
  tooltip: Classes.tooltipRoot,
  panelSection: Classes.panelSection
} as const;

export const PANEL_ID = EXTENSION_PANEL_ID;

const NOTEBOOK_FORMAT = 4;
const NOTEBOOK_MINOR_FORMAT = 5;

interface IMarkdownCell {
  readonly cell_type: 'markdown';
  readonly id: string;
  readonly metadata: { readonly editable?: boolean };
  readonly source: string[];
}

function markdownCell(
  index: number,
  source: string,
  locked: boolean
): IMarkdownCell {
  return {
    cell_type: 'markdown',
    id: `cell-${index}`,
    metadata: locked ? { editable: false } : {},
    source: source.split(/(?<=\n)/)
  };
}

export function notebookJson(
  sources: readonly string[],
  lockedIndexes: readonly number[] = []
): string {
  return JSON.stringify({
    cells: sources.map((source, index) =>
      markdownCell(index, source, lockedIndexes.includes(index))
    ),
    metadata: {},
    nbformat: NOTEBOOK_FORMAT,
    nbformat_minor: NOTEBOOK_MINOR_FORMAT
  });
}

export const TRAILING_SPACES_SOURCE =
  'It is stateless.   \nThe second line ends with spaces.   ';

export const SEEDED_NOTE = 'It keeps no memory.';
export const ORPHAN_NOTE = 'A note nobody references.';

export const SEEDED_BLOCKS: readonly string[] = [
  `${STATELESS.replace('stateless', '==stateless==[^hl-1]')}\n[^hl-1]: ${SEEDED_NOTE}\n`,
  CONTEXT.replace('deliberate process', '==green:deliberate process=='),
  `${BOOK.replace('*AI Engineering*', '==blue:*AI Engineering*==')}\n[^stray]: ${ORPHAN_NOTE}\n`
];

export const OVERVIEW_BLOCKS: readonly string[] = [
  '# Working with language models\n',
  `1. **It is ==stateless==[^hl-1].** Each call is independent. The model carries nothing from one request to the next.\n2. **It is ==green:bounded==.** The ==pink:context window== is finite.\n\n[^hl-1]: It keeps no memory between calls, so every request must carry what the model needs.\n`,
  "Because the model's knowledge is frozen and its input bounded, you need ==**context**, a deliberate process for putting the right information in front of it==.\n",
  `Chip Huyen's book ==blue:*AI Engineering*==[^hl-2] (2025) gave it a fuller treatment, and it is on the ==purple:reading list==.\n\n[^hl-2]: Read chapters 5 and 6 before the exam.\n`
];

export const HOSTILE_CELL = '>\t<div>&amp;x\n';
export const FINE_CELL = 'A perfectly ==fine== cell.\n';
export const PALETTE_ENTRY_LABEL = 'Copy Study Sheet to Clipboard';

export const ABOVE_BLOCKS: readonly string[] = [
  'The first paragraph says alpha.\n',
  'The second paragraph says ==beta==.\n'
];
export const REPEATED_TEXT = 'one ==foo== two ==foo== three\n';
