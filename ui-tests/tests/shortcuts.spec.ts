import { expect, test } from '@jupyterlab/galata';
import {
  expectDocument,
  expectDocumentMatching,
  focusSurface,
  hostWith,
  marks,
  panel,
  popoverField,
  SAMPLE,
  selectText,
  SURFACES
} from './helpers';

for (const surface of SURFACES) {
  test.describe(`shortcuts in a ${surface.name}`, () => {
    test('Alt H highlights and Alt Shift H removes', async ({
      page,
      tmpPath
    }) => {
      const path = await surface.open(page, tmpPath);
      await focusSurface(page, surface);
      await selectText(hostWith(page, surface, 'stateless'), 'stateless');
      await page.keyboard.press('Alt+h');
      await expect(marks(page)).toHaveCount(1);
      await expectDocumentMatching(page, path, /It is ==stateless==\./);
      await selectText(hostWith(page, surface, 'stateless'), 'stateless');
      await page.keyboard.press('Alt+Shift+H');
      await expect(marks(page)).toHaveCount(0);
      await expectDocument(page, path, SAMPLE);
    });

    test('Alt N opens the note editor and Alt Shift N the panel', async ({
      page,
      tmpPath
    }) => {
      await surface.open(page, tmpPath);
      await focusSurface(page, surface);
      await selectText(hostWith(page, surface, 'stateless'), 'stateless');
      await page.keyboard.press('Alt+n');
      await expect(popoverField(page)).toBeFocused();
      await page.keyboard.press('Escape');
      await focusSurface(page, surface);
      await page.keyboard.press('Alt+Shift+N');
      await expect(panel(page)).toBeVisible();
    });
  });
}
