import type { IJupyterLabPageFixture } from '@jupyterlab/galata';

export const STATELESS =
  '1. **It is stateless.** Each call is independent. The model carries nothing from one request to the next.\n2. **It is bounded.** The context window is finite.\n';
export const CONTEXT =
  "Because the model's knowledge is frozen and its input bounded, you need **context**, a deliberate process for putting the right information in front of it.\n";
export const BOOK =
  "Chip Huyen's book *AI Engineering* (2025) gave it a fuller treatment.\n";

export const SAMPLE_MARKDOWN = [STATELESS, CONTEXT, BOOK].join('\n');

export const MARKDOWN_FILE = 'sample.md';
export const NOTEBOOK_FILE = 'sample.ipynb';

const MARKDOWN_VIEWER_COMMAND = 'markdownviewer:open';
const NOTEBOOK_FORMAT = 4;
const NOTEBOOK_MINOR_FORMAT = 5;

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

export async function openMarkdownPreview(
  page: IJupyterLabPageFixture,
  source: string = SAMPLE_MARKDOWN,
  path: string = MARKDOWN_FILE
): Promise<void> {
  await page.contents.uploadContent(source, 'text', path);
  await page.evaluate(
    async ([command, file]) => {
      await window.jupyterapp.commands.execute(command, { path: file });
    },
    [MARKDOWN_VIEWER_COMMAND, path]
  );
  await page.locator('.jp-MarkdownViewer .jp-RenderedMarkdown').waitFor();
}

export async function openMarkdownNotebook(
  page: IJupyterLabPageFixture,
  sources: readonly string[] = [STATELESS, CONTEXT, BOOK],
  path: string = NOTEBOOK_FILE
): Promise<void> {
  await page.contents.uploadContent(notebookJson(sources), 'text', path);
  await page.notebook.open(path);
  await page.notebook.run();
}

export function renderedMarks(page: IJupyterLabPageFixture) {
  return page.locator('.jp-RenderedMarkdown mark');
}
