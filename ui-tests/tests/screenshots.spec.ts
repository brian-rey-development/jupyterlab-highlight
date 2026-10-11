import { expect, test } from '@jupyterlab/galata';
import * as path from 'node:path';
import { COLOR_LABELS, OVERVIEW_BLOCKS } from './fixtures';
import {
  hostWith,
  menuItem,
  marks,
  openHighlightMenu,
  openPanel,
  panel,
  selectText,
  MARKDOWN_SURFACE,
  NOTEBOOK_SURFACE,
  tooltip
} from './helpers';

const SCREENSHOT_DIR = path.resolve(__dirname, '../../docs/screenshots');
const VIEWPORT = { width: 1280, height: 800 };

function target(name: string): string {
  return path.join(SCREENSHOT_DIR, name);
}

test.describe('README screenshots', () => {
  test.skip(
    !process.env.CAPTURE_SCREENSHOTS,
    'Set CAPTURE_SCREENSHOTS=1 to regenerate docs/screenshots.'
  );
  test.use({ viewport: VIEWPORT });

  test('preview overview', async ({ page, tmpPath }) => {
    await MARKDOWN_SURFACE.open(page, tmpPath, OVERVIEW_BLOCKS);
    await expect(marks(page)).toHaveCount(6);
    await marks(page).filter({ hasText: 'AI Engineering' }).hover();
    await expect(tooltip(page)).toBeVisible();
    await page.screenshot({ path: target('preview-overview.png') });
  });

  test('context menu', async ({ page, tmpPath }) => {
    await MARKDOWN_SURFACE.open(page, tmpPath);
    const host = hostWith(page, MARKDOWN_SURFACE, 'context window');
    const point = await selectText(host, 'context window');
    await openHighlightMenu(page, point);
    await expect(menuItem(page, COLOR_LABELS.keyIdea)).toBeVisible();
    await page.screenshot({ path: target('context-menu.png') });
  });

  test('panel', async ({ page, tmpPath }) => {
    await NOTEBOOK_SURFACE.open(page, tmpPath, OVERVIEW_BLOCKS);
    await openPanel(page);
    await expect(panel(page)).toContainText(`${COLOR_LABELS.definition} (1)`);
    await page.screenshot({ path: target('panel.png') });
  });
});
