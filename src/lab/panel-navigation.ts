import { findMark } from './marks';
import type { IRow } from './panel-data';
import type { IPanelDeps } from './panel-deps';
import type { IDocumentAdapter, IMarkdownSource } from './sources';
import { isStale } from './steps';
import { flash, focusSoon } from './ui';

function currentSource(
  deps: IPanelDeps,
  adapter: IDocumentAdapter,
  row: IRow
): IMarkdownSource | null {
  const source = adapter
    .sources()
    .find(s => s.index === row.segment.source.index);
  if (!source) {
    deps.actions.notify('not-rendered');
    return null;
  }
  if (isStale(source, row.segment.text)) {
    deps.actions.notify('stale');
    return null;
  }
  return source;
}

/** Reveal the highlight of a row in the document, focus it and flash it. */
export async function jumpTo(
  deps: IPanelDeps,
  adapter: IDocumentAdapter,
  row: IRow
): Promise<void> {
  const source = currentSource(deps, adapter, row);
  if (!source) {
    return;
  }
  await adapter.reveal(source);
  const address = { sourceIndex: source.index, index: row.info.index };
  const mark = findMark(adapter, deps.hosts, address);
  if (!mark) {
    deps.actions.notify('jump-failed');
    return;
  }
  mark.scrollIntoView({ block: 'center' });
  focusSoon(mark, true);
  flash(mark);
}
