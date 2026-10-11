import { expect, test } from '@jupyterlab/galata';
import {
  CONTEXT,
  MENU_LABELS,
  SAMPLE,
  SAMPLE_BLOCKS,
  TRAILING_SPACES_SOURCE
} from './fixtures';
import {
  chooseFromMenu,
  expectDocument,
  hostWith,
  highlightText,
  MARKDOWN_SURFACE,
  marks,
  NOTEBOOK_SURFACE,
  openHighlightMenu,
  openLockedNotebook,
  popover,
  popoverField,
  pressInSelection,
  selectText,
  SURFACES,
  SHORTCUT_MODIFIER
} from './helpers';

const HIGHLIGHT_SHORTCUT = `${SHORTCUT_MODIFIER}+h`;
const LOCKED_WORD = 'stateless';
const OPEN_WORD = 'deliberate process';

test.describe('locked cells', () => {
  test('a cell with editable false is never edited', async ({
    page,
    tmpPath
  }) => {
    const path = await openLockedNotebook(page, tmpPath);
    await pressInSelection(
      page,
      NOTEBOOK_SURFACE,
      LOCKED_WORD,
      HIGHLIGHT_SHORTCUT
    );
    await pressInSelection(
      page,
      NOTEBOOK_SURFACE,
      OPEN_WORD,
      HIGHLIGHT_SHORTCUT
    );
    await expect(marks(page)).toHaveCount(1);
    const [first, ...rest] = SAMPLE_BLOCKS;
    const highlighted = CONTEXT.replace(OPEN_WORD, `==${OPEN_WORD}==`);
    await expectDocument(
      page,
      path,
      [first, highlighted, ...rest.slice(1)].join('\n')
    );
  });
});

test.describe('byte exact round trips', () => {
  test('trailing spaces survive applying and removing a highlight', async ({
    page,
    tmpPath
  }) => {
    const path = await MARKDOWN_SURFACE.open(page, tmpPath, [
      TRAILING_SPACES_SOURCE
    ]);
    await highlightText(page, MARKDOWN_SURFACE, LOCKED_WORD);
    await expect(marks(page)).toHaveCount(1);
    await expectDocument(
      page,
      path,
      TRAILING_SPACES_SOURCE.replace(LOCKED_WORD, `==${LOCKED_WORD}==`)
    );
    await pressInSelection(
      page,
      MARKDOWN_SURFACE,
      LOCKED_WORD,
      `${SHORTCUT_MODIFIER}+Shift+H`
    );
    await expect(marks(page)).toHaveCount(0);
    await expectDocument(page, path, TRAILING_SPACES_SOURCE);
  });
});

for (const surface of SURFACES) {
  test.describe(`edge cases in a ${surface.name}`, () => {
    test('saving a pending note that is empty creates a plain highlight', async ({
      page,
      tmpPath
    }) => {
      const path = await surface.open(page, tmpPath);
      const host = hostWith(page, surface, LOCKED_WORD);
      const point = await selectText(host, LOCKED_WORD);
      await openHighlightMenu(page, point);
      await chooseFromMenu(page, MENU_LABELS.addNote);
      await expect(popoverField(page)).toBeFocused();
      await popover(page).getByRole('button', { name: 'Save' }).click();
      await expect(popover(page)).toHaveCount(0);
      await expect(marks(page)).toHaveCount(1);
      await expectDocument(
        page,
        path,
        SAMPLE.replace(LOCKED_WORD, `==${LOCKED_WORD}==`)
      );
    });

    test('two quick highlight shortcuts leave one well formed highlight', async ({
      page,
      tmpPath
    }) => {
      const path = await surface.open(page, tmpPath);
      await pressInSelection(page, surface, LOCKED_WORD, HIGHLIGHT_SHORTCUT);
      await page.keyboard.press(HIGHLIGHT_SHORTCUT);
      await expect(marks(page)).toHaveCount(1);
      await expectDocument(
        page,
        path,
        SAMPLE.replace(LOCKED_WORD, `==${LOCKED_WORD}==`)
      );
    });
  });
}
