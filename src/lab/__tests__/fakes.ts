import { Signal } from '@lumino/signaling';
import type { Widget } from '@lumino/widgets';
import type { IDocumentAdapter, IMarkdownSource } from '../sources';

export function fakeSource(
  text: string,
  index = 0,
  isCell = false
): IMarkdownSource {
  return {
    index,
    isCell,
    text: () => text,
    host: () => null,
    apply: () => undefined,
    refresh: () => undefined
  };
}

export function fakeAdapter(
  sources: IMarkdownSource[],
  path = 'notes/doc.md',
  isNotebook = false
): IDocumentAdapter {
  const adapter: IDocumentAdapter = {
    widget: {} as Widget,
    path,
    isNotebook,
    isDisposed: false,
    changed: new Signal<IDocumentAdapter, void>({} as IDocumentAdapter),
    sources: () => sources,
    sourceOfNode: () => null,
    transact: fn => fn(),
    save: async () => undefined,
    reveal: async () => undefined,
    dispose: () => undefined
  };
  return adapter;
}
