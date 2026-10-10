import { Dialog, showDialog } from '@jupyterlab/apputils';
import type { IOrphanRow, IRow } from './panel-data';
import type { IPanelDeps } from './panel-deps';
import type { IDocumentAdapter } from './sources';

async function confirmDeleteNote(deps: IPanelDeps): Promise<boolean> {
  if (!deps.settings().confirmRemoveWithNote) {
    return true;
  }
  const { trans } = deps;
  const result = await showDialog({
    title: trans.__('Delete note?'),
    body: trans.__(
      'The note will be deleted. You can undo this in the editor.'
    ),
    buttons: [
      Dialog.cancelButton(),
      Dialog.warnButton({ label: trans.__('Delete note') })
    ]
  });
  return result.button.accept;
}

export function saveNote(
  deps: IPanelDeps,
  adapter: IDocumentAdapter,
  row: IRow,
  note: string
): Promise<boolean> {
  return deps.actions.setNote(adapter, row.segment, row.info.index, note);
}

export function removeRow(
  deps: IPanelDeps,
  adapter: IDocumentAdapter,
  row: IRow
): Promise<boolean> {
  return deps.actions.removeAt(adapter, row.segment, row.info.index);
}

export async function deleteOrphan(
  deps: IPanelDeps,
  adapter: IDocumentAdapter,
  orphan: IOrphanRow
): Promise<boolean> {
  if (!(await confirmDeleteNote(deps))) {
    return false;
  }
  return deps.actions.deleteDefinition(
    adapter,
    orphan.segment,
    orphan.identifier
  );
}
