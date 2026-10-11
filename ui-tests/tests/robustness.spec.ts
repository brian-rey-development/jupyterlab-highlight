import { expect, test, type IJupyterLabPageFixture } from '@jupyterlab/galata';
import {
  addNoteTo,
  expectDocumentMatching,
  highlightText,
  hostWith,
  marks,
  MARKDOWN_SURFACE,
  openMarkdownText,
  openNoteEditor,
  popover,
  popoverField,
  pressInSelection,
  readDocument,
  SURFACES,
  SHORTCUT_MODIFIER
} from './helpers';

const EMOJI_NOTE = '✅ 😀';
const EDITED_EMOJI_NOTE = 'x😀';
const LONE_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const NOTED_PHRASE = 'deliberate process';
const INNER_WORD = 'deliberate';
const NOTE_SHORTCUT = `${SHORTCUT_MODIFIER}+n`;
const AUTOLINK =
  'see http://a.com/?x=YWJj==&y=ZGVm== now\n\n==control== highlight\n';
const CODE_HIGHLIGHT = '==regex `\\d+` here==\n';
const NESTING_DEPTH = 300;
const DEEP_LIST = `${'- '.repeat(NESTING_DEPTH)}x\n`;
const RESPONSIVE_MS = 8_000;

async function expectResponsive(page: IJupyterLabPageFixture): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.readyState), {
      timeout: RESPONSIVE_MS
    })
    .toBe('complete');
}

for (const surface of SURFACES) {
  test.describe(`note edits in a ${surface.name}`, () => {
    test('the note shortcut inside a noted highlight edits its note', async ({
      page,
      tmpPath
    }) => {
      await surface.open(page, tmpPath);
      await highlightText(page, surface, NOTED_PHRASE);
      await addNoteTo(page, marks(page), 'Kept in the field.');
      await pressInSelection(page, surface, INNER_WORD, NOTE_SHORTCUT);
      await expect(popoverField(page)).toHaveValue('Kept in the field.');
      await expect(marks(page)).toHaveCount(1);
    });

    test('emoji notes survive an edit byte for byte', async ({
      page,
      tmpPath
    }) => {
      const path = await surface.open(page, tmpPath);
      await highlightText(page, surface, 'stateless');
      await addNoteTo(page, marks(page), EMOJI_NOTE);
      await expectDocumentMatching(page, path, /\[\^hl-1\]: ✅ 😀\n/);
      await openNoteEditor(page, marks(page));
      await popoverField(page).fill(EDITED_EMOJI_NOTE);
      await popover(page).getByRole('button', { name: 'Save' }).click();
      await expectDocumentMatching(page, path, /\[\^hl-1\]: x😀\n/);
      const text = await readDocument(page, path);
      expect(text).not.toMatch(LONE_SURROGATE);
      expect(text).not.toContain('✅');
    });
  });
}

test.describe('markdown that must stay untouched or interactive', () => {
  test('an autolink with equals signs is not highlighted', async ({
    page,
    tmpPath
  }) => {
    await openMarkdownText(page, tmpPath, AUTOLINK, 'control');
    await expect(marks(page)).toHaveCount(1);
    await expect(marks(page)).toHaveText('control');
    const host = hostWith(page, MARKDOWN_SURFACE, 'YWJj==&y=ZGVm==');
    await expect(host).toContainText('x=YWJj==&y=ZGVm==');
    await expect(host.locator('a')).toContainText('YWJj==&y=ZGVm==');
  });

  test('a code span with a backslash stays interactive', async ({
    page,
    tmpPath
  }) => {
    await openMarkdownText(page, tmpPath, CODE_HIGHLIGHT, 'regex');
    await expect(marks(page)).toHaveCount(1);
    await openNoteEditor(page, marks(page));
    await expect(popover(page)).toBeVisible();
  });

  test('a very deeply nested list does not freeze the page', async ({
    page,
    tmpPath
  }) => {
    const path = await openMarkdownText(page, tmpPath, DEEP_LIST, 'x');
    await pressInSelection(
      page,
      MARKDOWN_SURFACE,
      'x',
      `${SHORTCUT_MODIFIER}+h`
    );
    await expectResponsive(page);
    await expect(marks(page)).toHaveCount(0, { timeout: RESPONSIVE_MS });
    expect(await readDocument(page, path)).toBe(DEEP_LIST);
  });
});
