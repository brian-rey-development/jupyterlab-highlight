import { describe, expect, it, vi } from 'vitest';
import { RenderedHosts } from '../hosts';
import { collect, SegmentCache } from '../panel-data';
import { removeRow, saveRowNote } from '../panel-operations';
import { panelFixture } from './panel-fixtures';

vi.mock('@jupyterlab/apputils', () => ({
  Notification: { warning: vi.fn(), error: vi.fn() },
  showDialog: vi.fn(),
  Dialog: { cancelButton: () => ({}), warnButton: () => ({}) }
}));

vi.mock('@jupyterlab/rendermime', () => ({
  removeMath: (text: string) => ({ text, math: [] })
}));

function rowsOf(text: string) {
  const fx = panelFixture([text]);
  const cache = new SegmentCache(new RenderedHosts(() => undefined));
  const { rows } = collect(fx.adapter, cache, 'yellow');
  return { fx, rows };
}

describe('saveRowNote', () => {
  it('saves a note on a current snapshot', async () => {
    const { fx, rows } = rowsOf('==a== ==b==');
    expect(await saveRowNote(fx.deps, fx.adapter, rows[1], 'hello')).toBe(
      'saved'
    );
    expect(fx.sources[0].value).toContain('[^hl-1]: hello');
  });

  it('answers changed when the snapshot no longer resolves', async () => {
    const { fx, rows } = rowsOf('==a== ==b==');
    fx.sources[0].value = '==x== ==a== ==b==';
    const set = vi.spyOn(fx.actions, 'setNote');
    expect(await saveRowNote(fx.deps, fx.adapter, rows[1], 'hello')).toBe(
      'changed'
    );
    expect(set).not.toHaveBeenCalled();
  });

  it('answers rejected when the edit is refused', async () => {
    const { fx, rows } = rowsOf('==a==');
    vi.spyOn(fx.actions, 'setNote').mockResolvedValue(false);
    expect(await saveRowNote(fx.deps, fx.adapter, rows[0], 'x')).toBe(
      'rejected'
    );
  });
});

describe('removeRow', () => {
  it('removes the highlight of a current snapshot', async () => {
    const { fx, rows } = rowsOf('==a== ==b==');
    expect(await removeRow(fx.deps, fx.adapter, rows[0])).toBe(true);
    expect(fx.sources[0].value).toBe('a ==b==');
  });

  it('tells the user and removes nothing when the snapshot is stale', async () => {
    const { fx, rows } = rowsOf('==foo== ==foo==');
    fx.sources[0].value = '==new== ==foo== ==foo==';
    const notify = vi.spyOn(fx.actions, 'notify');
    expect(await removeRow(fx.deps, fx.adapter, rows[1])).toBe(false);
    expect(notify).toHaveBeenCalledWith('stale');
    expect(fx.sources[0].value).toBe('==new== ==foo== ==foo==');
  });
});
