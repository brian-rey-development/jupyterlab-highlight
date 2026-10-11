import { expect, test } from '@jupyterlab/galata';
import type { IJupyterLabPageFixture } from '@jupyterlab/galata';
import {
  ABOVE_BLOCKS,
  FINE_CELL,
  HOSTILE_CELL,
  PALETTE_ENTRY_LABEL,
  REPEATED_TEXT
} from './fixtures';
import {
  ACCEL,
  expectDocumentMatching,
  highlightText,
  NOTEBOOK_SURFACE,
  openMarkdownText,
  openPanel,
  panel,
  panelItems,
  readDocument,
  SURFACES
} from './helpers';
import type { ISurface } from './helpers';

const DRAFT_NOTE = 'A note for the second one.';
const PALETTE_COMMAND = 'apputils:activate-command-palette';
const PALETTE_INPUT = '.lm-CommandPalette-input';
const PALETTE_ITEM = '.lm-CommandPalette-item';
const NOTE_ON_FIRST_FOO = /==foo==\[\^hl-\d+\] two/;

async function openBlocks(
  page: IJupyterLabPageFixture,
  surface: ISurface,
  dir: string,
  blocks: readonly string[],
  ready: string
): Promise<string> {
  if (surface.isNotebook) {
    return surface.open(page, dir, blocks);
  }
  return openMarkdownText(page, dir, blocks.join('\n'), ready);
}

function rowOf(page: IJupyterLabPageFixture, text: string) {
  return panel(page).locator('li').filter({ hasText: text });
}

async function startEditing(
  page: IJupyterLabPageFixture,
  text: string
): Promise<void> {
  const row = rowOf(page, text).last();
  await row.getByRole('button', { name: /^Add note/ }).click();
  await row.getByRole('textbox', { name: 'Note' }).fill(DRAFT_NOTE);
}

for (const surface of SURFACES) {
  test.describe(`panel row identity with a ${surface.name}`, () => {
    test('an open editor stays on its highlight when one is added above', async ({
      page,
      tmpPath
    }) => {
      const path = await openBlocks(
        page,
        surface,
        tmpPath,
        ABOVE_BLOCKS,
        'alpha'
      );
      await openPanel(page);
      await startEditing(page, 'beta');
      await highlightText(page, surface, 'alpha');
      await expect(panelItems(page)).toHaveCount(2);
      const field = panel(page).getByRole('textbox', { name: /Note/ });
      await expect(field).toHaveValue(DRAFT_NOTE);
      await field.click();
      await page.keyboard.press(`${ACCEL}+Enter`);
      if (surface.isNotebook) {
        await expectDocumentMatching(
          page,
          path,
          /==beta==\[\^hl-\d+\][\s\S]*\[\^hl-\d+\]: A note for the second one\./
        );
      } else {
        await expect(panel(page).getByRole('alert')).toBeVisible();
        await expect(field).toHaveValue(DRAFT_NOTE);
      }
      expect(await readDocument(page, path)).not.toMatch(
        /==alpha==\[\^hl-\d+\]/
      );
    });

    test('a save on repeated text never lands on the first match', async ({
      page,
      tmpPath
    }) => {
      const path = await openBlocks(
        page,
        surface,
        tmpPath,
        [REPEATED_TEXT],
        'three'
      );
      await openPanel(page);
      await expect(panelItems(page)).toHaveCount(2);
      await startEditing(page, 'foo');
      await highlightText(page, surface, 'one');
      await expect(panelItems(page)).toHaveCount(3);
      const field = panel(page).getByRole('textbox', { name: /Note/ });
      await field.click();
      await page.keyboard.press(`${ACCEL}+Enter`);
      await expect(async () => {
        const text = await readDocument(page, path);
        const refused = await panel(page).getByRole('alert').count();
        expect(text.includes(DRAFT_NOTE) || refused > 0).toBe(true);
      }).toPass();
      expect(await readDocument(page, path)).not.toMatch(NOTE_ON_FIRST_FOO);
    });
  });
}

test.describe('a cell the analysis refuses', () => {
  test('leaves the palette and the panel working', async ({
    page,
    tmpPath
  }) => {
    await NOTEBOOK_SURFACE.open(page, tmpPath, [HOSTILE_CELL, FINE_CELL]);
    await openPanel(page);
    await expect(panelItems(page)).toHaveCount(1);
    await expect(panelItems(page).first()).toContainText('fine');
    await page.evaluate(async id => {
      await window.jupyterapp.commands.execute(id);
    }, PALETTE_COMMAND);
    await page.locator(PALETTE_INPUT).fill(PALETTE_ENTRY_LABEL);
    await expect(
      page.locator(PALETTE_ITEM).filter({ hasText: PALETTE_ENTRY_LABEL })
    ).toBeVisible();
    await page.keyboard.press('Escape');
  });
});
