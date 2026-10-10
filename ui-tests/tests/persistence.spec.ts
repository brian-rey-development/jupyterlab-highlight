import { expect, test as base } from '@jupyterlab/galata';
import { COLOR_LABELS, NOTE } from './fixtures';
import {
  addNoteTo,
  dismissKernelDialog,
  expectDocumentMatching,
  highlightText,
  marks,
  openNoteEditor,
  popoverField,
  SURFACES,
  tooltip
} from './helpers';

const test = base.extend({
  waitForApplication: async ({ baseURL: _ }, use) => {
    await use(async page => {
      await page.locator('#jupyterlab-splash').waitFor({ state: 'detached' });
    });
  }
});

for (const surface of SURFACES) {
  test(`a ${surface.name} keeps its highlights and notes after a reload`, async ({
    page,
    tmpPath
  }) => {
    const path = await surface.open(page, tmpPath);
    await highlightText(page, surface, 'stateless', COLOR_LABELS.definition);
    await addNoteTo(page, marks(page), NOTE);
    await expectDocumentMatching(page, path, /\[\^hl-1\]: It keeps no memory/);

    page.on('dialog', dialog => void dialog.accept());
    await page.reload();
    await page.locator('#jupyterlab-splash').waitFor({ state: 'detached' });

    if (surface.isNotebook) {
      await dismissKernelDialog(page);
    }
    await expect(marks(page)).toHaveCount(1);
    await expect(marks(page)).toHaveText('stateless');
    await marks(page).hover();
    await expect(tooltip(page)).toContainText(NOTE);
    await openNoteEditor(page, marks(page));
    await expect(popoverField(page)).toHaveValue(NOTE);
  });
}
