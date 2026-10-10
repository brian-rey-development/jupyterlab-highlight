import type { IJupyterLabPageFixture } from '@jupyterlab/galata';
import { expect, Locator } from '@playwright/test';
import {
  openMarkdownNotebook,
  openMarkdownPreview,
  readDocument,
  SAMPLE_BLOCKS,
  showMarkdownPreview,
  showNotebook
} from './fixtures';

export interface IPoint {
  readonly x: number;
  readonly y: number;
}

export interface ISurface {
  readonly name: string;
  readonly fileName: string;
  readonly hosts: string;
  open(
    page: IJupyterLabPageFixture,
    dir: string,
    blocks?: readonly string[]
  ): Promise<string>;
  show(page: IJupyterLabPageFixture, path: string): Promise<void>;
}

export const SURFACES: readonly ISurface[] = [
  {
    name: 'markdown preview',
    fileName: 'sample.md',
    hosts: '.jp-MarkdownViewer .jp-RenderedMarkdown',
    open: async (page, dir, blocks = SAMPLE_BLOCKS) => {
      const path = `${dir}/sample.md`;
      await openMarkdownPreview(page, path, blocks.join('\n'));
      return path;
    },
    show: showMarkdownPreview
  },
  {
    name: 'notebook cell',
    fileName: 'sample.ipynb',
    hosts: '.jp-Notebook .jp-MarkdownCell .jp-RenderedMarkdown',
    open: async (page, dir, blocks = SAMPLE_BLOCKS) => {
      const path = `${dir}/sample.ipynb`;
      await openMarkdownNotebook(page, path, blocks);
      return path;
    },
    show: showNotebook
  }
];

export const SAMPLE = SAMPLE_BLOCKS.join('\n');
export const ACCEL = 'ControlOrMeta';

export function marks(page: IJupyterLabPageFixture): Locator {
  return page.locator('mark.jp-hl');
}

export function hostWith(
  page: IJupyterLabPageFixture,
  surface: ISurface,
  text: string
): Locator {
  return page.locator(surface.hosts).filter({ hasText: text }).first();
}

export async function selectText(
  scope: Locator,
  text: string,
  occurrence = 0
): Promise<IPoint> {
  return scope.evaluate(
    (host, [needle, nth]) => {
      const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        nodes.push(n as Text);
      }
      const joined = nodes.map(n => n.data).join('');
      let from = -1;
      for (let i = 0; i <= Number(nth); i++) {
        from = joined.indexOf(String(needle), from + 1);
      }
      if (from < 0) {
        throw new Error(`Text not found: ${needle}`);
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
      range.setEnd(...locate(from + String(needle).length));
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      const rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    },
    [text, occurrence] as const
  );
}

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
  await expect(menuItem(page, 'Key idea')).toBeVisible();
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
  label = 'Key idea'
): Promise<void> {
  await selectAndChoose(page, hostWith(page, surface, text), text, label);
}

export async function expectDocument(
  page: IJupyterLabPageFixture,
  path: string,
  expected: string
): Promise<void> {
  await expect.poll(() => readDocument(page, path)).toBe(expected);
}

export async function expectDocumentMatching(
  page: IJupyterLabPageFixture,
  path: string,
  pattern: RegExp
): Promise<void> {
  await expect.poll(() => readDocument(page, path)).toMatch(pattern);
}

export function popover(page: IJupyterLabPageFixture): Locator {
  return page.locator('.jp-hl-Popover');
}

export function popoverField(page: IJupyterLabPageFixture): Locator {
  return popover(page).getByRole('textbox', { name: 'Note' });
}

export function tooltip(page: IJupyterLabPageFixture): Locator {
  return page.locator('.jp-hl-Tooltip');
}

export function panel(page: IJupyterLabPageFixture): Locator {
  return page.locator('#jp-hl-panel');
}

export async function openPanel(page: IJupyterLabPageFixture): Promise<void> {
  await page.evaluate(async () => {
    await window.jupyterapp.commands.execute(
      'jupyterlab-highlight:toggle-panel'
    );
  });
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
