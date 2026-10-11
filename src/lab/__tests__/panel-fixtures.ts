import { Signal } from '@lumino/signaling';
import { vi } from 'vitest';
import { DEFAULT_PALETTE, IPaletteEntry } from '../../core';
import { HighlightActions } from '../actions';
import { RenderedHosts } from '../hosts';
import type { IPanelDeps } from '../panel-deps';
import { DEFAULT_SETTINGS } from '../settings';
import { fakeAdapter, fakeSource, IFakeSource } from './fakes';
import { trans } from './react-harness';

export interface IPanelFixture {
  readonly deps: IPanelDeps;
  readonly actions: HighlightActions;
  readonly hosts: RenderedHosts;
  readonly sources: IFakeSource[];
  readonly adapter: ReturnType<typeof fakeAdapter>;
  readonly paletteChanged: Signal<unknown, readonly IPaletteEntry[]>;
}

export function panelFixture(
  texts: string[],
  options: { notebook?: boolean; path?: string } = {}
): IPanelFixture {
  const settings = { ...DEFAULT_SETTINGS, confirmRemoveWithNote: false };
  const hosts = new RenderedHosts(() => undefined);
  const actions = new HighlightActions({
    rendermime: { markdownParser: null },
    trans,
    settings: () => settings,
    emit: vi.fn()
  });
  const paletteChanged = new Signal<unknown, readonly IPaletteEntry[]>({});
  const sources = texts.map((text, i) => fakeSource(text, i, true));
  const adapter = fakeAdapter(sources, {
    isNotebook: options.notebook ?? true,
    path: options.path
  });
  const deps: IPanelDeps = {
    actions,
    hosts,
    trans,
    paletteChanged,
    palette: () => DEFAULT_PALETTE,
    settings: () => settings,
    exporter: { copy: vi.fn(), save: vi.fn() }
  };
  return { deps, actions, hosts, sources, adapter, paletteChanged };
}
