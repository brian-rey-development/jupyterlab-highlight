import { expect, test } from '@jupyterlab/galata';
import {
  BOOK,
  COLOR_LABELS,
  CONTEXT,
  MENU_LABELS,
  SAMPLE,
  STATELESS
} from './fixtures';
import {
  expectDocument,
  hostWith,
  highlightText,
  marks,
  menuItem,
  openHighlightMenu,
  popover,
  selectAndChoose,
  selectText,
  SURFACES
} from './helpers';

interface IPlacement {
  readonly name: string;
  readonly select: string;
  readonly from: string;
  readonly to: string;
}

const PLACEMENTS: readonly IPlacement[] = [
  {
    name: 'only the bold text',
    select: 'It is stateless.',
    from: '**It is stateless.**',
    to: '**==It is stateless.==**'
  },
  {
    name: 'part of the bold text',
    select: 'stateless',
    from: 'It is stateless.',
    to: 'It is ==stateless==.'
  },
  {
    name: 'bold and the plain text after it',
    select: 'It is stateless. Each call is independent.',
    from: '**It is stateless.** Each call is independent.',
    to: '==**It is stateless.** Each call is independent.=='
  },
  {
    name: 'a phrase that ends inside bold',
    select: 'you need cont',
    from: 'you need **context**',
    to: '==you need **context**=='
  }
];

for (const surface of SURFACES) {
  test.describe(`highlight in a ${surface.name}`, () => {
    test('the context submenu lists the palette and applies a color', async ({
      page,
      tmpPath
    }) => {
      const path = await surface.open(page, tmpPath);
      const point = await selectText(
        hostWith(page, surface, 'stateless'),
        'stateless'
      );
      await openHighlightMenu(page, point);
      for (const label of Object.values(COLOR_LABELS)) {
        await expect(menuItem(page, label)).toBeVisible();
      }
      await expect(menuItem(page, MENU_LABELS.removeHighlight)).toBeHidden();
      await menuItem(page, COLOR_LABELS.definition).click();
      await expect(marks(page)).toHaveCount(1);
      await expect(marks(page)).toHaveText('stateless');
      await expectDocument(
        page,
        path,
        SAMPLE.replace('It is stateless.', 'It is ==green:stateless==.')
      );
    });

    for (const placement of PLACEMENTS) {
      test(`highlights ${placement.name} with balanced markdown`, async ({
        page,
        tmpPath
      }) => {
        const path = await surface.open(page, tmpPath);
        await highlightText(page, surface, placement.select);
        await expect(marks(page)).toHaveCount(1);
        await expectDocument(
          page,
          path,
          SAMPLE.replace(placement.from, placement.to)
        );
      });
    }

    test('removing a highlight returns the original bytes', async ({
      page,
      tmpPath
    }) => {
      const path = await surface.open(page, tmpPath);
      await highlightText(page, surface, 'It is stateless.');
      await expect(marks(page)).toHaveCount(1);
      const host = hostWith(page, surface, 'stateless');
      const point = await selectText(host, 'stateless');
      await openHighlightMenu(page, point);
      await menuItem(page, MENU_LABELS.removeHighlight).click();
      await expect(marks(page)).toHaveCount(0);
      await expectDocument(page, path, SAMPLE);
    });

    test('a partial selection removes the whole touched highlight', async ({
      page,
      tmpPath
    }) => {
      const path = await surface.open(page, tmpPath);
      await highlightText(page, surface, 'Each call is independent.');
      await expect(marks(page)).toHaveCount(1);
      const host = hostWith(page, surface, 'independent');
      const point = await selectText(host, 'call is');
      await openHighlightMenu(page, point);
      await menuItem(page, MENU_LABELS.removeHighlight).click();
      await expect(marks(page)).toHaveCount(0);
      await expectDocument(page, path, SAMPLE);
    });

    test('highlights in the other blocks stay independent', async ({
      page,
      tmpPath
    }) => {
      const path = await surface.open(page, tmpPath);
      await highlightText(page, surface, 'deliberate process');
      await expect(marks(page)).toHaveCount(1);
      await highlightText(
        page,
        surface,
        'AI Engineering',
        COLOR_LABELS.example
      );
      await expect(marks(page)).toHaveCount(2);
      await expectDocument(
        page,
        path,
        [
          STATELESS,
          CONTEXT.replace('deliberate process', '==deliberate process=='),
          BOOK.replace('*AI Engineering*', '*==blue:AI Engineering==*')
        ].join('\n')
      );
    });

    test('recoloring from the popover changes only the color', async ({
      page,
      tmpPath
    }) => {
      const path = await surface.open(page, tmpPath);
      await highlightText(page, surface, 'stateless');
      await expect(marks(page)).toHaveCount(1);
      await marks(page).click();
      await popover(page)
        .getByRole('radio', { name: COLOR_LABELS.definition })
        .click();
      await popover(page).getByRole('button', { name: 'Save' }).click();
      await expectDocument(
        page,
        path,
        SAMPLE.replace('It is stateless.', 'It is ==green:stateless==.')
      );
      await marks(page).click();
      await popover(page)
        .getByRole('radio', { name: COLOR_LABELS.keyIdea })
        .click();
      await popover(page).getByRole('button', { name: 'Save' }).click();
      await expectDocument(
        page,
        path,
        SAMPLE.replace('It is stateless.', 'It is ==stateless==.')
      );
    });

    test('highlighting a highlighted word again keeps a single highlight', async ({
      page,
      tmpPath
    }) => {
      const path = await surface.open(page, tmpPath);
      await selectAndChoose(
        page,
        hostWith(page, surface, 'stateless'),
        'stateless',
        COLOR_LABELS.keyIdea
      );
      await selectAndChoose(
        page,
        hostWith(page, surface, 'stateless'),
        'stateless',
        COLOR_LABELS.keyIdea
      );
      await expect(marks(page)).toHaveCount(1);
      await expectDocument(
        page,
        path,
        SAMPLE.replace('It is stateless.', 'It is ==stateless==.')
      );
    });
  });
}
