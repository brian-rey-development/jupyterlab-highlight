import type { IOrphanRow } from './panel-data';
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
