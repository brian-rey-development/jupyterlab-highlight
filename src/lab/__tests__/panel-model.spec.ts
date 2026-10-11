import { describe, expect, it, vi } from 'vitest';
import { RenderedHosts } from '../hosts';
import { PanelModel } from '../panel-model';
import { fakeAdapter, fakeSource, IFakeSource } from './fakes';

function cell(text: string, index: number): IFakeSource {
  return fakeSource(text, index, true);
}

function setup(...texts: string[]) {
  const sources = texts.map((text, i) => cell(text, i));
  const adapter = fakeAdapter(sources, { isNotebook: true });
  const model = new PanelModel(new RenderedHosts(() => undefined));
  return { sources, adapter, model };
}

describe('PanelModel', () => {
  it('returns the same data while no markdown text changed', () => {
    const { adapter, model } = setup('==a==', 'plain');
    const first = model.read(adapter, 'yellow');
    expect(model.read(adapter, 'yellow')).toBe(first);
  });

  it('does not read the cache again for an unrelated change signal', () => {
    const { adapter, model, sources } = setup('==a==');
    const first = model.read(adapter, 'yellow');
    const spy = vi.spyOn(sources[0], 'host');
    adapter.changed.emit();
    expect(model.read(adapter, 'yellow')).toBe(first);
    expect(spy).not.toHaveBeenCalled();
  });

  it('reads again when a markdown text changes', () => {
    const { adapter, model, sources } = setup('==a==');
    const first = model.read(adapter, 'yellow');
    sources[0].value = '==a== ==b==';
    const next = model.read(adapter, 'yellow');
    expect(next).not.toBe(first);
    expect(next.rows).toHaveLength(2);
  });

  it('reads again for another default color or adapter', () => {
    const { adapter, model } = setup('==a==');
    const first = model.read(adapter, 'yellow');
    expect(model.read(adapter, 'green')).not.toBe(first);
    expect(model.read(setup('==a==').adapter, 'green').rows).toHaveLength(1);
  });

  it('keeps row keys across reads and forgets them on reset', () => {
    const { adapter, model, sources } = setup('==a==');
    const [first] = model.read(adapter, 'yellow').rows;
    sources[0].value = '==x== ==a==';
    const rows = model.read(adapter, 'yellow').rows;
    expect(rows[1].key).toBe(first.key);
    model.reset();
    expect(model.data.rows).toHaveLength(0);
    expect(model.read(adapter, 'yellow').rows[1].key).not.toBe(first.key);
  });

  it('is empty without an adapter', () => {
    const model = new PanelModel(new RenderedHosts(() => undefined));
    expect(model.read(null, 'yellow').rows).toEqual([]);
  });

  it('analyzes only the changed cell among 1000', () => {
    const texts = Array.from({ length: 1000 }, (_, i) => `==cell ${i}==`);
    const { adapter, model, sources } = setup(...texts);
    model.read(adapter, 'yellow');
    const spies = sources.map(s => vi.spyOn(s, 'host'));
    sources[7].value = '==edited==';
    model.read(adapter, 'yellow');
    const analyzed = spies.filter(spy => spy.mock.calls.length > 0);
    expect(analyzed).toHaveLength(1);
    expect(spies[7].mock.calls).toHaveLength(1);
  });
});
