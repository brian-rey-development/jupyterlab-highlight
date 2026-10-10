import { expect, test, type IJupyterLabPageFixture } from '@jupyterlab/galata';
import { SAMPLE } from './fixtures';
import {
  expectDocument,
  expectDocumentMatching,
  focusSurface,
  highlightText,
  hostWith,
  marks,
  panel,
  popoverField,
  selectText,
  SURFACES,
  type ISurface
} from './helpers';

const SELECTED_WORD = 'stateless';

async function selectWord(
  page: IJupyterLabPageFixture,
  surface: ISurface
): Promise<void> {
  await focusSurface(page, surface);
  await selectText(hostWith(page, surface, SELECTED_WORD), SELECTED_WORD);
}

for (const surface of SURFACES) {
  test.describe(`shortcuts in a ${surface.name}`, () => {
    test('Alt H highlights the selection', async ({ page, tmpPath }) => {
      const path = await surface.open(page, tmpPath);
      await selectWord(page, surface);
      await page.keyboard.press('Alt+h');
      await expect(marks(page)).toHaveCount(1);
      await expectDocumentMatching(page, path, /It is ==stateless==\./);
    });

    test('Alt Shift H removes the highlight', async ({ page, tmpPath }) => {
      const path = await surface.open(page, tmpPath);
      await highlightText(page, surface, SELECTED_WORD);
      await expect(marks(page)).toHaveCount(1);
      await selectWord(page, surface);
      await page.keyboard.press('Alt+Shift+H');
      await expect(marks(page)).toHaveCount(0);
      await expectDocument(page, path, SAMPLE);
    });

    test('Alt N opens the note editor', async ({ page, tmpPath }) => {
      await surface.open(page, tmpPath);
      await selectWord(page, surface);
      await page.keyboard.press('Alt+n');
      await expect(popoverField(page)).toBeFocused();
    });

    test('Alt Shift N shows the panel', async ({ page, tmpPath }) => {
      await surface.open(page, tmpPath);
      await focusSurface(page, surface);
      await page.keyboard.press('Alt+Shift+N');
      await expect(panel(page)).toBeVisible();
    });
  });
}
