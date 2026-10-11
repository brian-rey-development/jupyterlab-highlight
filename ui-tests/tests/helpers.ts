import type { IJupyterLabPageFixture } from '@jupyterlab/galata';
import { errors, expect, Locator } from '@playwright/test';
import {
  BLOCK_SEPARATOR,
  CLASS_NAMES,
  COLOR_LABELS,
  COMMAND_IDS,
  notebookJson,
  PANEL_ID,
  SAMPLE_BLOCKS
} from './fixtures';

export const ACCEL = 'ControlOrMeta';
export const SHORTCUT_MODIFIER =
  process.platform === 'darwin' ? 'Control' : 'Alt';

const LOCKED_CELL_INDEX = 0;
// JupyterLab 4.1 draws the active cell toolbar over the first line of a
// markdown cell, where it would catch the right clicks these tests aim at text.
const CELL_TOOLBAR_PASS_THROUGH = '.jp-cell-toolbar { pointer-events: none; }';

const KERNEL_DIALOG_APPEAR_MS = 3_000;
const SAVED_DOCUMENT_MS = 20_000;
const STATELESS_WORD = 'stateless';

export interface IPoint {
  readonly x: number;
  readonly y: number;
}

export interface ISurface {
  readonly name: string;
  readonly fileName: string;
  readonly isNotebook: boolean;
  readonly definitionBlock: 'first' | 'last';
  readonly hosts: string;
  open(
    page: IJupyterLabPageFixture,
    dir: string,
    blocks?: readonly string[]
  ): Promise<string>;
  show(page: IJupyterLabPageFixture, path: string): Promise<void>;
}

interface ICellContent {
  readonly source: string | string[];
}

interface IFileContent {
  readonly content: string | { cells: ICellContent[] };
}

async function executeCommand(
  page: IJupyterLabPageFixture,
  command: string,
  args: Record<string, string> = {}
): Promise<void> {
  await page.evaluate(
    async ({ id, options }) => {
      await window.jupyterapp.commands.execute(id, options);
    },
    { id: command, options: args }
  );
}

function cellsText(cells: readonly ICellContent[]): string {
  return cells
    .map(cell =>
      Array.isArray(cell.source) ? cell.source.join('') : cell.source
    )
    .join(BLOCK_SEPARATOR);
}

function fetchModel(
  page: IJupyterLabPageFixture,
  path: string
): Promise<IFileContent | null> {
  return page.evaluate(
    async (file): Promise<IFileContent | null> =>
      window.jupyterapp.serviceManager.contents
        .get(file, { content: true })
        .catch(() => null),
    path
  );
}

export async function readDocument(
  page: IJupyterLabPageFixture,
  path: string
): Promise<string> {
  if (path.endsWith('.ipynb')) {
    await executeCommand(page, COMMAND_IDS.docmanagerSave);
  }
  const model = await fetchModel(page, path);
  if (model === null) {
    return '';
  }
  return typeof model.content === 'string'
    ? model.content
    : cellsText(model.content.cells);
}

export async function showMarkdownPreview(
  page: IJupyterLabPageFixture,
  path: string,
  readyText: string = STATELESS_WORD
): Promise<void> {
  await executeCommand(page, COMMAND_IDS.markdownViewerOpen, { path });
  await page
    .locator('.jp-MarkdownViewer .jp-RenderedMarkdown')
    .filter({ hasText: readyText })
    .waitFor();
}

export async function openMarkdownText(
  page: IJupyterLabPageFixture,
  dir: string,
  text: string,
  readyText: string
): Promise<string> {
  const path = `${dir}/custom.md`;
  await page.contents.uploadContent(text, 'text', path);
  await showMarkdownPreview(page, path, readyText);
  return path;
}

export async function dismissKernelDialog(
  page: IJupyterLabPageFixture
): Promise<void> {
  const noKernel = page
    .locator('.jp-Dialog')
    .getByRole('button', { name: 'No Kernel' });
  try {
    await noKernel.waitFor({
      state: 'visible',
      timeout: KERNEL_DIALOG_APPEAR_MS
    });
  } catch (error) {
    if (error instanceof errors.TimeoutError) {
      return;
    }
    throw error;
  }
  await noKernel.click();
}

export async function showNotebook(
  page: IJupyterLabPageFixture,
  path: string
): Promise<void> {
  await page.evaluate(
    ({ id, file }) => {
      void window.jupyterapp.commands.execute(id, {
        path: file,
        factory: 'Notebook'
      });
    },
    { id: COMMAND_IDS.docmanagerOpen, file: path }
  );
  await dismissKernelDialog(page);
  await page.locator('.jp-MarkdownCell .jp-RenderedMarkdown').first().waitFor();
  await page.addStyleTag({ content: CELL_TOOLBAR_PASS_THROUGH });
}

export const MARKDOWN_SURFACE: ISurface = {
  name: 'markdown preview',
  fileName: 'sample.md',
  isNotebook: false,
  definitionBlock: 'last',
  hosts: '.jp-MarkdownViewer .jp-RenderedMarkdown',
  open: async (page, dir, blocks = SAMPLE_BLOCKS) => {
    const path = `${dir}/sample.md`;
    await page.contents.uploadContent(
      blocks.join(BLOCK_SEPARATOR),
      'text',
      path
    );
    await showMarkdownPreview(page, path);
    return path;
  },
  show: showMarkdownPreview
};

export const NOTEBOOK_SURFACE: ISurface = {
  name: 'notebook cell',
  fileName: 'sample.ipynb',
  isNotebook: true,
  definitionBlock: 'first',
  hosts: '.jp-Notebook .jp-MarkdownCell .jp-RenderedMarkdown',
  open: async (page, dir, blocks = SAMPLE_BLOCKS) => {
    const path = `${dir}/sample.ipynb`;
    await page.contents.uploadContent(notebookJson(blocks), 'text', path);
    await showNotebook(page, path);
    return path;
  },
  show: showNotebook
};

export const SURFACES: readonly ISurface[] = [
  MARKDOWN_SURFACE,
  NOTEBOOK_SURFACE
];

export function marks(page: IJupyterLabPageFixture): Locator {
  return page.locator(`mark.${CLASS_NAMES.mark}`);
}

export function hostWith(
  page: IJupyterLabPageFixture,
  surface: ISurface,
  text: string
): Locator {
  return page.locator(surface.hosts).filter({ hasText: text }).first();
}

interface ISelectionTarget {
  readonly needle: string;
  readonly occurrence: number;
}

/* eslint-disable max-lines-per-function -- serialized into the page, so its helpers must live inside it */
export async function selectText(
  scope: Locator,
  needle: string,
  occurrence = 0
): Promise<IPoint> {
  const target: ISelectionTarget = { needle, occurrence };
  return scope.evaluate((host, wanted) => {
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n instanceof Text) {
        nodes.push(n);
      }
    }
    const joined = nodes.map(n => n.data).join('');
    let from = -1;
    for (let i = 0; i <= wanted.occurrence; i++) {
      from = joined.indexOf(wanted.needle, from + 1);
    }
    if (from < 0) {
      throw new Error(`Text not found: ${wanted.needle}`);
    }
    const locate = (offset: number): [Text, number] => {
      let seen = 0;
      for (const node of nodes) {
        if (offset <= seen + node.data.length) {
          return [node, offset - seen];
        }
        seen += node.data.length;
      }
      throw new Error('offset out of range');
    };
    const range = document.createRange();
    range.setStart(...locate(from));
    range.setEnd(...locate(from + wanted.needle.length));
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    const rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }, target);
}
/* eslint-enable max-lines-per-function */

export function menuItem(page: IJupyterLabPageFixture, label: string): Locator {
  const labelPattern = new RegExp(`^${label}$`);
  return page.locator('.lm-Menu-item').filter({
    has: page.locator('.lm-Menu-itemLabel', { hasText: labelPattern })
  });
}

export async function openHighlightMenu(
  page: IJupyterLabPageFixture,
  point: IPoint
): Promise<void> {
  await page.mouse.click(point.x, point.y, { button: 'right' });
  const submenu = page
    .locator('.lm-Menu-item[data-type="submenu"]')
    .filter({ hasText: /^Highlight/ });
  await submenu.hover();
  await expect(menuItem(page, COLOR_LABELS.keyIdea)).toBeVisible();
}

export async function chooseFromMenu(
  page: IJupyterLabPageFixture,
  label: string
): Promise<void> {
  await menuItem(page, label).click();
}

export async function selectAndChoose(
  page: IJupyterLabPageFixture,
  scope: Locator,
  text: string,
  label: string,
  occurrence = 0
): Promise<void> {
  const point = await selectText(scope, text, occurrence);
  await openHighlightMenu(page, point);
  await chooseFromMenu(page, label);
}

export async function highlightText(
  page: IJupyterLabPageFixture,
  surface: ISurface,
  text: string,
  label: string = COLOR_LABELS.keyIdea
): Promise<void> {
  await selectAndChoose(page, hostWith(page, surface, text), text, label);
}

export async function expectDocument(
  page: IJupyterLabPageFixture,
  path: string,
  expected: string
): Promise<void> {
  await expect
    .poll(() => readDocument(page, path), { timeout: SAVED_DOCUMENT_MS })
    .toBe(expected);
}

export async function expectDocumentMatching(
  page: IJupyterLabPageFixture,
  path: string,
  pattern: RegExp
): Promise<void> {
  await expect
    .poll(() => readDocument(page, path), { timeout: SAVED_DOCUMENT_MS })
    .toMatch(pattern);
}

export function popover(page: IJupyterLabPageFixture): Locator {
  return page.locator(`.${CLASS_NAMES.popover}`);
}

export function popoverField(page: IJupyterLabPageFixture): Locator {
  return popover(page).getByRole('textbox', { name: 'Note' });
}

export function tooltip(page: IJupyterLabPageFixture): Locator {
  return page.locator(`.${CLASS_NAMES.tooltip}`);
}

export function panel(page: IJupyterLabPageFixture): Locator {
  return page.locator(`#${PANEL_ID}`);
}

export function panelItems(page: IJupyterLabPageFixture): Locator {
  return panel(page).locator(`div.${CLASS_NAMES.panelSection} > ul > li`);
}

export async function openPanel(page: IJupyterLabPageFixture): Promise<void> {
  await executeCommand(page, COMMAND_IDS.togglePanel);
  await expect(panel(page)).toBeVisible();
}

export async function openNoteEditor(
  page: IJupyterLabPageFixture,
  mark: Locator
): Promise<void> {
  await mark.click();
  await expect(popoverField(page)).toBeFocused();
}

export async function addNoteTo(
  page: IJupyterLabPageFixture,
  mark: Locator,
  note: string
): Promise<void> {
  await openNoteEditor(page, mark);
  await popoverField(page).fill(note);
  await popover(page).getByRole('button', { name: 'Save' }).click();
  await expect(popover(page)).toHaveCount(0);
}

export async function focusSurface(
  page: IJupyterLabPageFixture,
  surface: ISurface
): Promise<void> {
  const host = page.locator(surface.hosts).first();
  await host.click({ position: { x: 1, y: 1 } });
  await page.keyboard.press('Escape');
  await expect(host).toBeVisible();
}

export function dialog(page: IJupyterLabPageFixture): Locator {
  return page.locator('.jp-Dialog');
}

export function dialogButton(
  page: IJupyterLabPageFixture,
  name: string
): Locator {
  return dialog(page).getByRole('button', { name, exact: true });
}

export function keepEditing(scope: Locator): Locator {
  return scope.getByRole('button', { name: /^Keep editing/ });
}

export async function openLockedNotebook(
  page: IJupyterLabPageFixture,
  dir: string
): Promise<string> {
  const path = `${dir}/locked.ipynb`;
  const json = notebookJson(SAMPLE_BLOCKS, [LOCKED_CELL_INDEX]);
  await page.contents.uploadContent(json, 'text', path);
  await showNotebook(page, path);
  return path;
}

export function studySheetButton(page: IJupyterLabPageFixture): Locator {
  return panel(page).getByRole('button', { name: 'Save study sheet' });
}

export async function saveStudySheet(
  page: IJupyterLabPageFixture
): Promise<void> {
  await studySheetButton(page).click();
}

export async function pressInSelection(
  page: IJupyterLabPageFixture,
  surface: ISurface,
  text: string,
  shortcut: string
): Promise<void> {
  await focusSurface(page, surface);
  await selectText(hostWith(page, surface, text), text);
  await page.keyboard.press(shortcut);
}
