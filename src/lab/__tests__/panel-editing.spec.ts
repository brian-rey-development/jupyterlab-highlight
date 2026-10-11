import { afterEach, describe, expect, it, vi } from 'vitest';
import { click, unmountAll } from './react-harness';
import { panelFixture } from './panel-fixtures';
import {
  alerts,
  button,
  field,
  items,
  mountPanel,
  typeInto
} from './panel-helpers';

vi.mock('@jupyterlab/apputils', () => ({
  Notification: { warning: vi.fn(), error: vi.fn() },
  showDialog: vi.fn(),
  Dialog: { cancelButton: () => ({}), warnButton: () => ({}) }
}));

vi.mock('@jupyterlab/rendermime', () => ({
  removeMath: (text: string) => ({ text, math: [] })
}));

const TWICE = 'one ==foo== two ==foo== three';
const CHANGED = 'The document changed. Copy your note, then reopen the editor.';

afterEach(unmountAll);

async function openSecond(text = TWICE) {
  const fx = panelFixture([text]);
  const panel = await mountPanel(fx);
  const [, second] = items(panel);
  await click(button(second, /^Add note to foo/));
  const area = field(panel);
  if (!area) {
    throw new Error('expected an open editor');
  }
  await typeInto(area, 'my draft');
  return { fx, panel };
}

describe('an open panel editor', () => {
  it('keeps its draft when a highlight is added above', async () => {
    const { fx, panel } = await openSecond();
    fx.sources[0].value = `==new== ${TWICE}`;
    await panel.refresh();
    expect(field(panel)?.value).toBe('my draft');
    expect(items(panel)[2].contains(field(panel))).toBe(true);
    expect(items(panel)[2].textContent).toContain('foo');
  });

  it('refuses to save onto the wrong highlight after that insertion', async () => {
    const { fx, panel } = await openSecond();
    fx.sources[0].value = `==new== ${TWICE}`;
    await panel.refresh();
    await click(button(panel.mounted.container, /^Save the note/));
    expect(alerts(panel)).toContain(CHANGED);
    expect(fx.sources[0].value).toBe(`==new== ${TWICE}`);
    expect(field(panel)?.value).toBe('my draft');
  });

  it('keeps its draft when a highlight above is removed', async () => {
    const { fx, panel } = await openSecond();
    fx.sources[0].value = 'one foo two ==foo== three';
    await panel.refresh();
    expect(field(panel)?.value).toBe('my draft');
    await click(button(panel.mounted.container, /^Save the note/));
    expect(alerts(panel)).toContain(CHANGED);
    expect(fx.sources[0].value).toBe('one foo two ==foo== three');
  });

  it('stays visible with a notice when its highlight is removed', async () => {
    const { fx, panel } = await openSecond();
    fx.sources[0].value = 'one ==foo== two foo three';
    await panel.refresh();
    expect(field(panel)?.value).toBe('my draft');
    expect(panel.mounted.container.textContent).toContain(
      'no longer in the document'
    );
    await click(button(panel.mounted.container, /^Save the note/));
    expect(alerts(panel)).toContain(CHANGED);
  });

  it('is discarded only on request when its highlight is gone', async () => {
    const { fx, panel } = await openSecond();
    fx.sources[0].value = 'one ==foo== two foo three';
    await panel.refresh();
    await click(button(panel.mounted.container, /^Cancel editing/));
    await click(button(panel.mounted.container, /^Discard changes/));
    expect(field(panel)).toBeNull();
    expect(panel.mounted.container.textContent).not.toContain(
      'no longer in the document'
    );
    expect(items(panel)).toHaveLength(1);
  });

  it('keeps the edited row among the others under a color filter', async () => {
    const fx = panelFixture(['==a== ==green:b==']);
    const panel = await mountPanel(fx);
    await click(button(items(panel)[1], /^Add note to b/));
    await click(button(panel.mounted.container, /^Key idea \(1\)$/));
    expect(field(panel)).not.toBeNull();
    expect(items(panel)).toHaveLength(2);
  });

  it('saves into the right highlight when the document is unchanged', async () => {
    const { fx, panel } = await openSecond();
    await click(button(panel.mounted.container, /^Save the note/));
    await vi.waitFor(() => expect(field(panel)).toBeNull());
    expect(fx.sources[0].value).toContain(
      'one ==foo== two ==foo==[^hl-1] three'
    );
    expect(fx.sources[0].value).toContain('[^hl-1]: my draft');
  });
});

describe('after a panel save', () => {
  it('shows the saved text until the document data catches up', async () => {
    const { panel } = await openSecond();
    await click(button(panel.mounted.container, /^Save the note/));
    await vi.waitFor(() => expect(field(panel)).toBeNull());
    expect(
      items(panel)[1].querySelector('.jp-hl-Panel-note')?.textContent
    ).toBe('my draft');
  });

  it('puts focus back on the edit button', async () => {
    const { panel } = await openSecond();
    await click(button(panel.mounted.container, /^Save the note/));
    await vi.waitFor(() => expect(field(panel)).toBeNull());
    expect(document.activeElement?.getAttribute('aria-label')).toMatch(
      /^Add note to foo|^Edit note on foo/
    );
  });
});

describe('a panel editor with the same text twice', () => {
  it('stays on the first foo when a highlight is added above', async () => {
    const fx = panelFixture(['==foo== ==foo==']);
    const panel = await mountPanel(fx);
    await click(button(items(panel)[0], /^Add note to foo/));
    fx.sources[0].value = '==new== ==foo== ==foo==';
    await panel.refresh();
    expect(items(panel)[1].contains(field(panel))).toBe(true);
    await click(button(panel.mounted.container, /^Save the note/));
    expect(alerts(panel)).toContain(CHANGED);
    expect(fx.sources[0].value).toBe('==new== ==foo== ==foo==');
  });
});
