import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_ANALYZE_LENGTH } from '../../core';
import { fakeAdapter, fakeSource } from './fakes';
import { panelFixture } from './panel-fixtures';
import { button, items, mountPanel } from './panel-helpers';
import { click, unmountAll } from './react-harness';

vi.mock('@jupyterlab/apputils', () => ({
  Notification: { warning: vi.fn(), error: vi.fn() },
  showDialog: vi.fn(),
  Dialog: { cancelButton: () => ({}), warnButton: () => ({}) }
}));

vi.mock('@jupyterlab/rendermime', () => ({
  removeMath: (text: string) => ({ text, math: [] })
}));

afterEach(unmountAll);

describe('PanelView', () => {
  it('shows the file name of the document as a header', async () => {
    const fx = panelFixture(['==a=='], { path: 'notes/deep/study.ipynb' });
    const panel = await mountPanel(fx);
    expect(panel.mounted.container.querySelector('h2')?.textContent).toBe(
      'study.ipynb'
    );
  });

  it('shows a missing note as a badge on its row', async () => {
    const fx = panelFixture(['==a==[^hl-1] ==b==']);
    const panel = await mountPanel(fx);
    const [first, second] = items(panel);
    expect(first.textContent).toContain('Note missing');
    expect(second.textContent).not.toContain('Note missing');
  });

  it('lists the links of a note as reachable anchors', async () => {
    const text = '==a==[^hl-1]\n\n[^hl-1]: see [docs](https://a.dev/x) now\n';
    const panel = await mountPanel(panelFixture([text]));
    const links = panel.mounted.container.querySelectorAll<HTMLAnchorElement>(
      '[aria-label="Links in this note"] a'
    );
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('https://a.dev/x');
    expect(links[0].getAttribute('target')).toBe('_blank');
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');
    expect(links[0].tabIndex).toBe(0);
  });

  it('shows no link list for a note without links', async () => {
    const text = '==a==[^hl-1]\n\n[^hl-1]: just words\n';
    const panel = await mountPanel(panelFixture([text]));
    expect(
      panel.mounted.container.querySelector('.jp-hl-Panel-links')
    ).toBeNull();
  });

  it('filters by color and says when nothing matches', async () => {
    const panel = await mountPanel(panelFixture(['==a== ==green:b==']));
    await click(button(panel.mounted.container, /^Definition \(1\)$/));
    expect(items(panel)).toHaveLength(1);
    await click(button(panel.mounted.container, /^Example \(0\)$/));
    expect(panel.mounted.container.textContent).toContain(
      'No highlights with this color.'
    );
  });

  it('resets the filter when the document changes', async () => {
    const fx = panelFixture(['==a== ==green:b==']);
    const panel = await mountPanel(fx);
    await click(button(panel.mounted.container, /^Definition \(1\)$/));
    const other = panelFixture(['==c== ==green:d=='], { path: 'other.ipynb' });
    await panel.refresh(other);
    expect(items(panel)).toHaveLength(2);
    expect(
      button(panel.mounted.container, 'All').getAttribute('aria-pressed')
    ).toBe('true');
  });

  it('announces the skipped cells with the singular form', async () => {
    const huge = `==${'a'.repeat(MAX_ANALYZE_LENGTH)}==`;
    const fx = panelFixture(['==a==']);
    const adapter = fakeAdapter(
      [fakeSource('==a==', 0, true), fakeSource(huge, 3, true)],
      {
        isNotebook: true
      }
    );
    const panel = await mountPanel({ ...fx, adapter });
    const status = Array.from(
      panel.mounted.container.querySelectorAll('[role="status"]')
    ).map(el => el.textContent);
    expect(status).toContain(
      'This cell is too large to analyze and is not listed (Cell 4).'
    );
  });
});
