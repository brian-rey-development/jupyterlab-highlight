import type { IJupyterLabPageFixture } from '@jupyterlab/galata';
import type { Locator } from '@playwright/test';

export const STATELESS =
  '1. **It is stateless.** Each call is independent. The model carries nothing from one request to the next.\n2. **It is bounded.** The context window is finite.\n';
export const CONTEXT =
  "Because the model's knowledge is frozen and its input bounded, you need **context**, a deliberate process for putting the right information in front of it.\n";
export const BOOK =
  "Chip Huyen's book *AI Engineering* (2025) gave it a fuller treatment.\n";

export const SAMPLE_BLOCKS: readonly string[] = [STATELESS, CONTEXT, BOOK];
export const SAMPLE_MARKDOWN = SAMPLE_BLOCKS.join('\n');

export const MARKDOWN_FILE = 'sample.md';
export const NOTEBOOK_FILE = 'sample.ipynb';

const MARKDOWN_VIEWER_COMMAND = 'markdownviewer:open';
const NOTEBOOK_FORMAT = 4;
const NOTEBOOK_MINOR_FORMAT = 5;
const BLOCK_SEPARATOR = '\n';

interface IMarkdownCell {
  readonly cell_type: 'markdown';
  readonly id: string;
  readonly metadata: Record<string, never>;
  readonly source: string[];
}

function markdownCell(index: number, source: string): IMarkdownCell {
  return {
    cell_type: 'markdown',
    id: `cell-${index}`,
    metadata: {},
    source: source.split(/(?<=\n)/)
  };
}

export function notebookJson(sources: readonly string[]): string {
  return JSON.stringify({
    cells: sources.map((source, index) => markdownCell(index, source)),
    metadata: {},
    nbformat: NOTEBOOK_FORMAT,
    nbformat_minor: NOTEBOOK_MINOR_FORMAT
  });
}

interface IFileContent {
  readonly content: string | { cells: { source: string | string[] }[] };
}

export async function readDocument(
  page: IJupyterLabPageFixture,
  path: string
): Promise<string> {
  if (path.endsWith('.ipynb')) {
    await page.evaluate(async () => {
      await window.jupyterapp.commands.execute('docmanager:save');
    });
  }
  const model = await page.evaluate(
    (file): Promise<IFileContent> =>
      window.jupyterapp.serviceManager.contents.get(file, {
        content: true
      }) as Promise<IFileContent>,
    path
  );
  if (typeof model.content === 'string') {
    return model.content;
  }
  return model.content.cells
    .map(cell =>
      Array.isArray(cell.source) ? cell.source.join('') : cell.source
    )
    .join(BLOCK_SEPARATOR);
}

export async function showMarkdownPreview(
  page: IJupyterLabPageFixture,
  path: string
): Promise<void> {
  await page.evaluate(
    async ([command, file]) => {
      await window.jupyterapp.commands.execute(command, { path: file });
    },
    [MARKDOWN_VIEWER_COMMAND, path]
  );
  await page
    .locator('.jp-MarkdownViewer .jp-RenderedMarkdown')
    .filter({ hasText: 'stateless' })
    .waitFor();
}

const KERNEL_DIALOG_TIMEOUT_MS = 10_000;

export async function dismissKernelDialog(
  page: IJupyterLabPageFixture
): Promise<void> {
  const noKernel = page
    .locator('.jp-Dialog')
    .getByRole('button', { name: 'No Kernel' });
  await noKernel
    .click({ timeout: KERNEL_DIALOG_TIMEOUT_MS })
    .catch(() => undefined);
}

export async function showNotebook(
  page: IJupyterLabPageFixture,
  path: string
): Promise<void> {
  await page.evaluate(file => {
    void window.jupyterapp.commands.execute('docmanager:open', {
      path: file,
      factory: 'Notebook'
    });
  }, path);
  await dismissKernelDialog(page);
  await page.locator('.jp-MarkdownCell .jp-RenderedMarkdown').first().waitFor();
}

export async function openMarkdownPreview(
  page: IJupyterLabPageFixture,
  path: string,
  source: string = SAMPLE_MARKDOWN
): Promise<void> {
  await page.contents.uploadContent(source, 'text', path);
  await showMarkdownPreview(page, path);
}

export async function openMarkdownNotebook(
  page: IJupyterLabPageFixture,
  path: string,
  blocks: readonly string[] = SAMPLE_BLOCKS
): Promise<void> {
  await page.contents.uploadContent(notebookJson(blocks), 'text', path);
  await showNotebook(page, path);
}

export function renderedMarks(page: IJupyterLabPageFixture): Locator {
  return page.locator('.jp-RenderedMarkdown mark.jp-hl');
}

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
