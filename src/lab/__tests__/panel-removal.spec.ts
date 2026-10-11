import { afterEach, describe, expect, it, vi } from 'vitest';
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

const ORPHANS =
  '==a==[^hl-1]\n\n[^hl-1]: kept\n\n[^hl-8]: first lost\n\n[^hl-9]: second lost\n';

function titles(root: ParentNode): string[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>('.jp-hl-Panel-text')
  ).map(el => el.getAttribute('aria-label') ?? '');
}

describe('focus after removing a highlight', () => {
  it('moves to the highlight that took its place', async () => {
    const fx = panelFixture(['==a== ==b== ==c==']);
    const panel = await mountPanel(fx);
    await click(button(items(panel)[1], /^Remove highlight b/));
    await vi.waitFor(() => expect(fx.sources[0].value).toBe('==a== b ==c=='));
    await panel.refresh();
    expect(items(panel)).toHaveLength(2);
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^c,/);
  });

  it('moves to the previous highlight when the last one went', async () => {
    const fx = panelFixture(['==a== ==b=='], { notebook: false });
    const panel = await mountPanel(fx);
    await click(button(items(panel)[1], /^Remove highlight b/));
    await vi.waitFor(() => expect(fx.sources[0].value).toBe('==a== b'));
    await panel.refresh();
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(/^a,/);
  });

  it('falls back to the panel when the only highlight went', async () => {
    const fx = panelFixture(['==a==']);
    const panel = await mountPanel(fx);
    await click(button(items(panel)[0], /^Remove highlight a/));
    expect(panel.onRemoved).toHaveBeenCalledTimes(1);
  });
});

describe('orphan notes', () => {
  it('names the delete button after the start of the note', async () => {
    const panel = await mountPanel(panelFixture([ORPHANS]));
    expect(
      button(panel.mounted.container, 'Delete note first lost')
    ).toBeTruthy();
    expect(panel.mounted.container.textContent).not.toContain('hl-8');
  });

  it('truncates a long note in the button name', async () => {
    const long = `==a==\n\n[^hl-8]: ${'word '.repeat(30)}\n`;
    const panel = await mountPanel(panelFixture([long]));
    const name = Array.from(
      panel.mounted.container.querySelectorAll('button')
    ).map(b => b.getAttribute('aria-label') ?? '');
    const delete_ = name.find(n => n.startsWith('Delete note word'));
    expect(delete_?.endsWith('...')).toBe(true);
    expect((delete_ ?? '').length).toBeLessThan(70);
  });

  it('focuses the next orphan after deleting one', async () => {
    const fx = panelFixture([ORPHANS]);
    vi.spyOn(fx.actions, 'confirmDeleteNote').mockResolvedValue(true);
    const panel = await mountPanel(fx);
    await click(button(panel.mounted.container, /^Delete note first lost/));
    await vi.waitFor(() =>
      expect(fx.sources[0].value).not.toContain('first lost')
    );
    await panel.refresh();
    expect(document.activeElement).toBe(
      button(panel.mounted.container, /^Delete note second lost/)
    );
  });

  it('falls back to the panel after deleting the last orphan', async () => {
    const fx = panelFixture(['==a==\n\n[^hl-8]: only lost\n']);
    vi.spyOn(fx.actions, 'confirmDeleteNote').mockResolvedValue(true);
    const panel = await mountPanel(fx);
    await click(button(panel.mounted.container, /^Delete note only lost/));
    await vi.waitFor(() => expect(panel.onRemoved).toHaveBeenCalled());
    expect(titles(panel.mounted.container)).toHaveLength(1);
  });

  it('keeps the orphan and the focus when the deletion is declined', async () => {
    const fx = panelFixture([ORPHANS]);
    vi.spyOn(fx.actions, 'confirmDeleteNote').mockResolvedValue(false);
    const panel = await mountPanel(fx);
    await click(button(panel.mounted.container, /^Delete note first lost/));
    expect(panel.onRemoved).not.toHaveBeenCalled();
    expect(fx.sources[0].value).toBe(ORPHANS);
  });
});
