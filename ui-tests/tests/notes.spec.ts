import { expect, test } from '@jupyterlab/galata';
import {
  CLASS_NAMES,
  COLOR_LABELS,
  MENU_LABELS,
  NOTE,
  SAMPLE,
  SAMPLE_BLOCKS
} from './fixtures';
import {
  ACCEL,
  addNoteTo,
  chooseFromMenu,
  dialogButton,
  expectDocument,
  expectDocumentMatching,
  hostWith,
  highlightText,
  keepEditing,
  marks,
  openHighlightMenu,
  openNoteEditor,
  popover,
  popoverField,
  selectText,
  SURFACES,
  tooltip,
  type ISurface
} from './helpers';

const DELETE_BUTTON = /^Remove highlight/;
const DRAFT_NOTE = 'A draft that is not saved yet.';
const DISCARD_QUESTION = 'Discard your changes?';
const EDITED_NOTE = 'No memory is kept between calls.';

function withNote(surface: ISurface, note: string, color: string): string {
  const definition = `\n[^hl-1]: ${note}\n`;
  const [first, ...rest] = SAMPLE_BLOCKS;
  const blocks = [
    first.replace('It is stateless.', `It is ==${color}:stateless==[^hl-1].`),
    ...rest
  ];
  const index = surface.definitionBlock === 'first' ? 0 : blocks.length - 1;
  return blocks
    .map((block, i) => (i === index ? block + definition : block))
    .join('\n');
}

for (const surface of SURFACES) {
  test.describe(`notes in a ${surface.name}`, () => {
    test('adds a note from the popover', async ({ page, tmpPath }) => {
      const path = await surface.open(page, tmpPath);
      await highlightText(page, surface, 'stateless');
      await addNoteTo(page, marks(page), NOTE);
      await expect(marks(page)).toHaveClass(new RegExp(CLASS_NAMES.hasNote));
      await expectDocumentMatching(
        page,
        path,
        /It is ==stateless==\[\^hl-1\]\.[\s\S]*\[\^hl-1\]: It keeps no memory between calls\./
      );
    });

    test('edits and then deletes the note', async ({ page, tmpPath }) => {
      const path = await surface.open(page, tmpPath);
      await highlightText(page, surface, 'stateless');
      await addNoteTo(page, marks(page), NOTE);
      await openNoteEditor(page, marks(page));
      await expect(popoverField(page)).toHaveValue(NOTE);
      await popoverField(page).fill(EDITED_NOTE);
      await popover(page).getByRole('button', { name: 'Save' }).click();
      await expectDocumentMatching(page, path, /\[\^hl-1\]: No memory is kept/);
      await openNoteEditor(page, marks(page));
      await popover(page).getByRole('button', { name: DELETE_BUTTON }).click();
      await page.getByRole('button', { name: 'Remove', exact: true }).click();
      await expect(marks(page)).toHaveCount(0);
      await expectDocument(page, path, SAMPLE);
    });

    test('Escape closes the popover and returns focus to the mark', async ({
      page,
      tmpPath
    }) => {
      await surface.open(page, tmpPath);
      await highlightText(page, surface, 'stateless');
      await marks(page).focus();
      await page.keyboard.press('Enter');
      await expect(popoverField(page)).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(popover(page)).toHaveCount(0);
      await expect(marks(page)).toBeFocused();
    });

    test('Escape on a changed draft asks and a second Escape keeps editing', async ({
      page,
      tmpPath
    }) => {
      await surface.open(page, tmpPath);
      await highlightText(page, surface, 'stateless');
      await openNoteEditor(page, marks(page));
      await popoverField(page).fill(DRAFT_NOTE);
      await page.keyboard.press('Escape');
      await expect(popover(page)).toContainText(DISCARD_QUESTION);
      await page.keyboard.press('Escape');
      await expect(keepEditing(popover(page))).toHaveCount(0);
      await expect(popoverField(page)).toHaveValue(DRAFT_NOTE);
    });

    test('clicking elsewhere never discards a draft', async ({
      page,
      tmpPath
    }) => {
      await surface.open(page, tmpPath);
      await highlightText(page, surface, 'stateless');
      await openNoteEditor(page, marks(page));
      await popoverField(page).fill(DRAFT_NOTE);
      await page
        .locator('#jp-main-statusbar')
        .click({ position: { x: 1, y: 1 } });
      await expect(popover(page)).toBeVisible();
      await expect(popoverField(page)).toHaveValue(DRAFT_NOTE);
    });

    test('removing a highlight with a note defaults to Cancel', async ({
      page,
      tmpPath
    }) => {
      await surface.open(page, tmpPath);
      await highlightText(page, surface, 'stateless');
      await addNoteTo(page, marks(page), NOTE);
      await openNoteEditor(page, marks(page));
      await popover(page).getByRole('button', { name: DELETE_BUTTON }).click();
      await expect(dialogButton(page, 'Cancel')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(marks(page)).toHaveCount(1);
    });

    test('Accel Enter saves the note', async ({ page, tmpPath }) => {
      const path = await surface.open(page, tmpPath);
      await highlightText(page, surface, 'stateless');
      await openNoteEditor(page, marks(page));
      await popoverField(page).fill(NOTE);
      await page.keyboard.press(`${ACCEL}+Enter`);
      await expect(popover(page)).toHaveCount(0);
      await expectDocumentMatching(
        page,
        path,
        /\[\^hl-1\]: It keeps no memory/
      );
    });

    test('adds a highlight with a note and a chosen color in one step', async ({
      page,
      tmpPath
    }) => {
      const path = await surface.open(page, tmpPath);
      const host = hostWith(page, surface, 'stateless');
      const point = await selectText(host, 'stateless');
      await openHighlightMenu(page, point);
      await chooseFromMenu(page, MENU_LABELS.addNote);
      await expect(popoverField(page)).toBeFocused();
      await popover(page)
        .getByRole('radio', { name: COLOR_LABELS.definition })
        .click();
      await popoverField(page).fill(NOTE);
      await popover(page).getByRole('button', { name: 'Save' }).click();
      await expect(marks(page)).toHaveCount(1);
      await expectDocument(page, path, withNote(surface, NOTE, 'green'));
    });

    test('cancelling a pending note changes nothing', async ({
      page,
      tmpPath
    }) => {
      const path = await surface.open(page, tmpPath);
      const host = hostWith(page, surface, 'stateless');
      const point = await selectText(host, 'stateless');
      await openHighlightMenu(page, point);
      await chooseFromMenu(page, MENU_LABELS.addNote);
      await popoverField(page).fill(NOTE);
      await popover(page).getByRole('button', { name: 'Cancel' }).click();
      await popover(page).getByRole('button', { name: 'Discard' }).click();
      await expect(popover(page)).toHaveCount(0);
      await expect(marks(page)).toHaveCount(0);
      await expectDocument(page, path, SAMPLE);
    });

    test('the tooltip shows the rendered note on hover', async ({
      page,
      tmpPath
    }) => {
      await surface.open(page, tmpPath);
      await highlightText(page, surface, 'stateless');
      await addNoteTo(page, marks(page), 'It keeps **no** memory.');
      await expect(tooltip(page)).toHaveCount(0);
      await marks(page).hover();
      await expect(tooltip(page)).toBeVisible();
      await expect(tooltip(page).locator('strong')).toHaveText('no');
      await page.mouse.move(0, 0);
      await expect(tooltip(page)).toHaveCount(0);
    });

    test('the tooltip shows on keyboard focus and Escape hides it', async ({
      page,
      tmpPath
    }) => {
      await surface.open(page, tmpPath);
      await highlightText(page, surface, 'stateless');
      await addNoteTo(page, marks(page), NOTE);
      await marks(page).blur();
      await marks(page).focus();
      await expect(tooltip(page)).toContainText(NOTE);
      await expect(marks(page)).toHaveAttribute('aria-describedby', /.+/);
      await page.keyboard.press('Escape');
      await expect(tooltip(page)).toHaveCount(0);
    });
  });
}
