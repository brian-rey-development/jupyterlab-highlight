import { Widget } from '@lumino/widgets';
import { describe, expect, it, vi } from 'vitest';
import { HighlightApi } from '../api';
import { RenderedHosts } from '../hosts';
import { HighlightRegistry } from '../registry';
import { ICapture } from '../selection';
import { textSegment } from '../segments';
import type { IHighlightChange } from '../../tokens';
import { fakeAdapter, fakeSource } from './fakes';

const hosts = new RenderedHosts(() => undefined);

function create(
  adapters = new Map<Widget, ReturnType<typeof fakeAdapter>>(),
  activeCapture: () => ICapture | null = () => null
) {
  const registry = new HighlightRegistry();
  const api = new HighlightApi({
    registry,
    hosts,
    adapterOf: widget => adapters.get(widget) ?? null,
    activeCapture
  });
  return { api, registry };
}

describe('HighlightApi', () => {
  it('returns no highlights for unknown widgets', () => {
    expect(create().api.highlightsOf(new Widget())).toEqual([]);
  });

  it('lists the highlights of a tracked widget', () => {
    const adapter = fakeAdapter([fakeSource('==x==')]);
    const { api } = create(new Map([[adapter.widget, adapter]]));
    expect(api.highlightsOf(adapter.widget).map(h => h.text)).toEqual(['x']);
  });

  it('reports the active capture with the highlights it touches', () => {
    const adapter = fakeAdapter([fakeSource('==x== y')]);
    const segment = {
      ...textSegment(adapter.sources()[0], hosts),
      touched: [0]
    };
    const capture = { adapter, segments: [segment], text: 'x', failure: null };
    let active: ICapture | null = capture;
    const { api } = create(undefined, () => active);
    expect(api.currentSelection()).toMatchObject({
      path: 'notes/doc.md',
      text: 'x',
      highlights: [{ text: 'x' }]
    });
    active = null;
    expect(api.currentSelection()).toBeNull();
  });

  it('forwards palette and change signals with itself as sender', () => {
    const { api, registry } = create();
    const palette = vi.fn();
    const changed = vi.fn();
    api.paletteChanged.connect(palette);
    api.changed.connect(changed);
    registry.updateSettings({ ...registry.settings, defaultColor: 'green' });
    const change: IHighlightChange = {
      kind: 'note-set',
      path: 'a.md',
      text: 'x',
      color: 'green',
      note: 'why **x** matters'
    };
    registry.emit(change);
    expect(palette).toHaveBeenCalledTimes(1);
    expect(palette).toHaveBeenCalledWith(api, registry.palette);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledWith(api, change);
  });

  it('stops forwarding once disposed', () => {
    const { api, registry } = create();
    const palette = vi.fn();
    api.paletteChanged.connect(palette);
    api.dispose();
    registry.updateSettings({ ...registry.settings, defaultColor: 'green' });
    expect(palette).not.toHaveBeenCalled();
  });

  it('keeps its never throws contract for hostile documents', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const adapter = fakeAdapter([fakeSource('==x==')]);
    adapter.sources = () => {
      throw new Error('disposed');
    };
    const adapters = new Map([[adapter.widget, adapter]]);
    const { api } = create(adapters, () => {
      throw new Error('capture crashed');
    });
    expect(api.highlightsOf(adapter.widget)).toEqual([]);
    expect(api.currentSelection()).toBeNull();
    quiet.mockRestore();
  });
});
