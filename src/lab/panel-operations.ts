import { resolveLive, SaveResult } from './note-save';
import type { IOrphanRow, IRow } from './panel-data';
import type { IPanelDeps } from './panel-deps';
import type { IDocumentAdapter } from './sources';

export async function deleteOrphan(
  { actions }: IPanelDeps,
  adapter: IDocumentAdapter,
  orphan: IOrphanRow
): Promise<boolean> {
  if (!(await actions.confirmDeleteNote())) {
    return false;
  }
  return actions.deleteDefinition(adapter, orphan.segment, orphan.identifier);
}

export async function saveRowNote(
  { actions, hosts }: IPanelDeps,
  adapter: IDocumentAdapter,
  { segment, info }: IRow,
  note: string
): Promise<SaveResult> {
  const live = resolveLive(hosts, segment, info.index);
  if (!live) {
    return 'changed';
  }
  const done = await actions.setNote(adapter, live.segment, live.index, note);
  return done ? 'saved' : 'rejected';
}

export async function removeRow(
  { actions, hosts }: IPanelDeps,
  adapter: IDocumentAdapter,
  { segment, info }: IRow
): Promise<boolean> {
  const live = resolveLive(hosts, segment, info.index);
  if (!live) {
    actions.notify('stale');
    return false;
  }
  return actions.removeAt(adapter, live.segment, live.index);
}
