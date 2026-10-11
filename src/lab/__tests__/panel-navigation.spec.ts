import { afterEach, describe, expect, it, vi } from 'vitest';
import { collect, SegmentCache } from '../panel-data';
import { jumpTo } from '../panel-navigation';
import { panelFixture } from './panel-fixtures';
import { NOTED, NOTED_HTML, renderedDoc } from './ui-fixtures';

vi.mock('@jupyterlab/apputils', () => ({
  Notification: { warning: vi.fn(), error: vi.fn() },
  showDialog: vi.fn(),
  Dialog: { cancelButton: () => ({}), warnButton: () => ({}) }
}));

vi.mock('@jupyterlab/rendermime', () => ({
  removeMath: (text: string) => ({ text, math: [] })
}));

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

function setup(rendered: boolean) {
  const doc = renderedDoc(NOTED, NOTED_HTML);
  const fx = panelFixture([NOTED]);
  const deps = { ...fx.deps, hosts: doc.hosts };
  const notify = vi.spyOn(fx.actions, 'notify');
  const cache = new SegmentCache(doc.hosts);
  const [row] = collect(doc.adapter, cache, 'yellow').rows;
  if (!rendered) {
    doc.source.host = () => null;
  }
  return { doc, deps, notify, row };
}

describe('jumpTo', () => {
  it('reveals, scrolls to, focuses and flashes the mark', async () => {
    vi.useFakeTimers();
    const { doc, deps, row } = setup(true);
    const scroll = vi.fn();
    const [mark] = doc.marks();
    mark.scrollIntoView = scroll;
    await jumpTo(deps, doc.adapter, row);
    vi.runAllTimers();
    expect(scroll).toHaveBeenCalledWith({ block: 'center' });
    expect(document.activeElement).toBe(mark);
  });

  it('says so when the source is no longer there', async () => {
    const { doc, deps, notify, row } = setup(true);
    vi.spyOn(doc.adapter, 'sources').mockReturnValue([]);
    await jumpTo(deps, doc.adapter, row);
    expect(notify).toHaveBeenCalledWith('not-rendered');
  });

  it('says so when the text changed since the row was listed', async () => {
    const { doc, deps, notify, row } = setup(true);
    doc.source.value = `${NOTED}more`;
    await jumpTo(deps, doc.adapter, row);
    expect(notify).toHaveBeenCalledWith('stale');
  });

  it('says so when the mark is not in the rendered view', async () => {
    const { doc, deps, notify, row } = setup(false);
    await jumpTo(deps, doc.adapter, row);
    expect(notify).toHaveBeenCalledWith('jump-failed');
  });
});
