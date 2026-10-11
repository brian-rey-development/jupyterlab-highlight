import React from 'react';
import { Classes, MAX_ORPHAN_NAME_CHARS } from './constants';
import { ButtonRow, IButtonSpec } from './controls';
import type { IOrphanRow } from './panel-data';
import type { IListProps } from './panel-deps';
import { DELETE_SELECTOR, useRemovalFocus } from './panel-focus';
import { deleteOrphan } from './panel-operations';

const ELLIPSIS = '...';

function shortened(markdown: string): string {
  const text = markdown.replace(/\s+/g, ' ').trim();
  return text.length > MAX_ORPHAN_NAME_CHARS
    ? `${text.slice(0, MAX_ORPHAN_NAME_CHARS)}${ELLIPSIS}`
    : text;
}

interface IOrphanProps extends IListProps {
  readonly orphan: IOrphanRow;
  onDeleted(): void;
}

function orphanSpec({
  deps,
  adapter,
  orphan,
  onDeleted
}: IOrphanProps): IButtonSpec {
  const { trans } = deps;
  const remove = async (): Promise<void> => {
    if (await deleteOrphan(deps, adapter, orphan)) {
      onDeleted();
    }
  };
  const subject = shortened(orphan.markdown) || orphan.label;
  return {
    id: 'delete',
    label: trans.__('Delete note'),
    name: trans.__('Delete note %1', subject),
    onClick: () => void remove()
  };
}

function OrphanRowView(props: IOrphanProps): React.ReactElement {
  return (
    <li className={Classes.panelItem}>
      <p className={Classes.panelNote}>{props.orphan.markdown}</p>
      <ButtonRow buttons={[orphanSpec(props)]} />
    </li>
  );
}

interface IOrphanListProps extends IListProps {
  readonly orphans: readonly IOrphanRow[];
}

function OrphanList({ orphans, ...rest }: IOrphanListProps) {
  const [list, removed] = useRemovalFocus(
    orphans.length,
    rest.onRemoved,
    DELETE_SELECTOR
  );
  return (
    <ul className={Classes.panelList} ref={list}>
      {orphans.map((orphan, index) => (
        <OrphanRowView
          key={orphan.key}
          orphan={orphan}
          {...rest}
          onDeleted={() => removed(index)}
        />
      ))}
    </ul>
  );
}

export function Orphans(props: IOrphanListProps): React.ReactElement | null {
  if (props.orphans.length === 0) {
    return null;
  }
  return (
    <section className={Classes.panelSection}>
      <h3>{props.deps.trans.__('Notes without a highlight')}</h3>
      <OrphanList {...props} />
    </section>
  );
}
