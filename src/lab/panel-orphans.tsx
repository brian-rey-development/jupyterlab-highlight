import React from 'react';
import { Classes } from './constants';
import { ButtonRow, IButtonSpec } from './panel-controls';
import type { IOrphanRow } from './panel-data';
import type { IPanelDeps } from './panel-deps';
import { deleteOrphan } from './panel-operations';
import type { IDocumentAdapter } from './sources';

export interface IListProps {
  readonly deps: IPanelDeps;
  readonly adapter: IDocumentAdapter;
  onRemoved(): void;
}

function orphanSpec(
  { deps, adapter, onRemoved }: IListProps,
  orphan: IOrphanRow
): IButtonSpec {
  const { trans } = deps;
  const remove = async (): Promise<void> => {
    if (await deleteOrphan(deps, adapter, orphan)) {
      onRemoved();
    }
  };
  return {
    id: 'delete',
    label: trans.__('Delete note'),
    name: trans.__('Delete note %1', orphan.label),
    onClick: () => void remove()
  };
}

function OrphanRowView({
  orphan,
  ...rest
}: IListProps & { orphan: IOrphanRow }): React.ReactElement {
  return (
    <li className={Classes.panelItem}>
      <p className={Classes.panelNote}>{orphan.markdown}</p>
      <ButtonRow buttons={[orphanSpec(rest, orphan)]} />
    </li>
  );
}

export function Orphans({
  orphans,
  ...rest
}: IListProps & { orphans: readonly IOrphanRow[] }): React.ReactElement | null {
  if (orphans.length === 0) {
    return null;
  }
  const { trans } = rest.deps;
  return (
    <section className={Classes.panelSection}>
      <h3>{trans.__('Notes without a highlight')}</h3>
      <ul className={Classes.panelList}>
        {orphans.map(orphan => (
          <OrphanRowView key={orphan.key} orphan={orphan} {...rest} />
        ))}
      </ul>
    </section>
  );
}
