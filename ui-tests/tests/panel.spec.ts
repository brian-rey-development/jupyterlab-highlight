import { expect, test } from '@jupyterlab/galata';
import {
  CLASS_NAMES,
  COLOR_LABELS,
  ORPHAN_NOTE,
  SEEDED_BLOCKS,
  SEEDED_NOTE
} from './fixtures';
import {
  ACCEL,
  expectDocumentMatching,
  marks,
  openPanel,
  panel,
  panelItems,
  SURFACES
} from './helpers';

const SEEDED_HIGHLIGHT_COUNT = 3;
const SHEET_PERMISSIONS = ['clipboard-read', 'clipboard-write'];

for (const surface of SURFACES) {
  test.describe(`panel with a ${surface.name}`, () => {
    test.beforeEach(async ({ page, tmpPath }) => {
      await surface.open(page, tmpPath, SEEDED_BLOCKS);
      await openPanel(page);
    });

    test('follows a document that was just opened', async ({ page }) => {
      await expect(panelItems(page)).toHaveCount(SEEDED_HIGHLIGHT_COUNT);
      await expect(panelItems(page).first()).toContainText('stateless');
    });

    test('lists highlights with colors, notes and orphans', async ({
      page
    }) => {
      const items = panelItems(page);
      await expect(items).toHaveCount(SEEDED_HIGHLIGHT_COUNT);
      await expect(items.nth(0)).toContainText('stateless');
      await expect(items.nth(0)).toContainText(COLOR_LABELS.keyIdea);
      await expect(items.nth(0)).toContainText(SEEDED_NOTE);
      await expect(items.nth(1)).toContainText(COLOR_LABELS.definition);
      await expect(items.nth(2)).toContainText(COLOR_LABELS.example);
      await expect(panel(page)).toContainText('Notes without a highlight');
      await expect(panel(page)).toContainText(ORPHAN_NOTE);
    });

    test('filters by color', async ({ page }) => {
      const items = panelItems(page);
      const chip = panel(page).getByRole('button', {
        name: new RegExp(`^${COLOR_LABELS.definition}`)
      });
      await chip.click();
      await expect(chip).toHaveAttribute('aria-pressed', 'true');
      await expect(items).toHaveCount(1);
      await expect(items.first()).toContainText('deliberate process');
      await panel(page).getByRole('button', { name: 'All' }).click();
      await expect(items).toHaveCount(SEEDED_HIGHLIGHT_COUNT);
    });

    test('jumping to a highlight flashes and focuses it', async ({ page }) => {
      await panel(page)
        .getByRole('button', { name: /^deliberate process, / })
        .click();
      const target = marks(page).filter({ hasText: 'deliberate process' });
      await expect(target).toHaveClass(new RegExp(CLASS_NAMES.flash));
      await expect(target).toBeFocused();
    });

    test('edits a note inline and saves it to the document', async ({
      page,
      tmpPath
    }) => {
      const row = panel(page)
        .locator('li')
        .filter({ hasText: 'AI Engineering' });
      await row.getByRole('button', { name: /^Add note/ }).click();
      await row.getByRole('textbox', { name: 'Note' }).fill('Chip Huyen, 2025');
      await page.keyboard.press(`${ACCEL}+Enter`);
      await expect(row).toContainText('Chip Huyen, 2025');
      await expectDocumentMatching(
        page,
        `${tmpPath}/${surface.fileName}`,
        /\[\^hl-\d+\]: Chip Huyen, 2025/
      );
    });

    test('deletes an orphaned note', async ({ page, tmpPath }) => {
      const orphan = panel(page).locator('li').filter({ hasText: ORPHAN_NOTE });
      await orphan.getByRole('button', { name: /^Delete note/ }).click();
      await page
        .locator('.jp-Dialog')
        .getByRole('button', { name: 'Delete' })
        .click();
      await expect(panel(page)).not.toContainText(ORPHAN_NOTE);
      await expectDocumentMatching(
        page,
        `${tmpPath}/${surface.fileName}`,
        /^(?![\s\S]*stray)/
      );
    });
  });
}

test.describe('export', () => {
  test.use({ permissions: SHEET_PERMISSIONS });

  for (const surface of SURFACES) {
    test(`copies the study sheet of a ${surface.name}`, async ({
      page,
      tmpPath
    }) => {
      await surface.open(page, tmpPath, SEEDED_BLOCKS);
      await openPanel(page);
      await panel(page)
        .getByRole('button', { name: 'Copy study sheet' })
        .click();
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toContain(`# Highlights of ${surface.fileName}`);
      const sheet = await page.evaluate(() => navigator.clipboard.readText());
      expect(sheet).toContain('==stateless==');
      expect(sheet).toContain('==green:deliberate process==');
      expect(sheet).toContain(`  ${SEEDED_NOTE}`);
    });

    test(`saves the study sheet of a ${surface.name} next to it`, async ({
      page,
      tmpPath
    }) => {
      await surface.open(page, tmpPath, SEEDED_BLOCKS);
      await openPanel(page);
      await panel(page)
        .getByRole('button', { name: 'Save study sheet' })
        .click();
      const stem = surface.fileName.replace(/\.[^.]+$/, '');
      const sheet = `${tmpPath}/${stem}-highlights.md`;
      await expectDocumentMatching(page, sheet, /# Highlights of /);
      await expectDocumentMatching(page, sheet, /==green:deliberate process==/);
      await expect(
        page.getByRole('tab', { name: `${stem}-highlights.md` })
      ).toBeVisible();
    });
  }
});
