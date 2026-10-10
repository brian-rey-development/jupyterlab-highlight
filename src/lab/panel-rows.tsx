import React, { useEffect, useRef, useState } from 'react';
import type { IPaletteEntry } from '../core';
import { Classes } from './constants';
import { ButtonRow, IButtonSpec, NoteEditor } from './panel-controls';
import type { IOrphanRow, IRow } from './panel-data';
import type { IPanelDeps } from './panel-deps';
import { jumpTo } from './panel-navigation';
import { deleteOrphan } from './panel-operations';
import type { IDocumentAdapter } from './sources';

interface IRowProps {
  readonly deps: IPanelDeps;
  readonly adapter: IDocumentAdapter;
  readonly row: IRow;
  readonly entry: IPaletteEntry | undefined;
  onRemoved(): void;
}

function rowMeta(
  { trans }: IPanelDeps,
  adapter: IDocumentAdapter,
  { info }: IRow,
  entry?: IPaletteEntry
): string {
  const label = entry?.label ?? info.color;
  return adapter.isNotebook
    ? trans.__('%1, cell %2', label, info.sourceIndex + 1)
    : label;
}

function RowTitle(props: IRowProps & { meta: string }): React.ReactElement {
  const { deps, adapter, row, meta } = props;
  const { info } = row;
  const swatch = `${Classes.swatch} ${Classes.swatchPrefix}${info.color}`;
  return (
    <button
      type="button"
      className={Classes.panelText}
      aria-label={deps.trans.__('%1, %2', info.text, meta)}
      onClick={() => void jumpTo(deps, adapter, row)}
    >
      <span className={swatch} aria-hidden="true" />
      {info.text}
    </button>
  );
}

interface IRowActionProps extends IRowProps {
  readonly meta: string;
}

function editSpec(
  { deps, row, meta }: IRowActionProps,
  edit: Pick<IButtonSpec, 'buttonRef' | 'onClick'>
): IButtonSpec {
  const { trans } = deps;
  const { text, note } = row.info;
  const adding = note === null;
  return {
    id: 'edit',
    label: adding ? trans.__('Add note') : trans.__('Edit note'),
    name: adding
      ? trans.__('Add note to %1, %2', text, meta)
      : trans.__('Edit note on %1, %2', text, meta),
    ...edit
  };
}

function removeSpec(props: IRowActionProps): IButtonSpec {
  const { deps, adapter, row, meta, onRemoved } = props;
  const remove = async (): Promise<void> => {
    const { segment, info } = row;
    if (await deps.actions.removeAt(adapter, segment, info.index)) {
      onRemoved();
    }
  };
  return {
    id: 'remove',
    label: deps.trans.__('Remove highlight'),
    name: deps.trans.__('Remove highlight %1, %2', row.info.text, meta),
    onClick: () => void remove()
  };
}

function useRestoreFocus(editing: boolean) {
  const ref = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) {
      ref.current?.focus();
    }
    wasEditing.current = editing;
  }, [editing]);
  return ref;
}

function EditingNote(
  props: IRowProps & { frozen: IRow; onClose(): void }
): React.ReactElement {
  const { deps, adapter, frozen, onClose } = props;
  const { segment, info } = frozen;
  return (
    <NoteEditor
      trans={deps.trans}
      initial={info.note ?? ''}
      onSave={note => deps.actions.setNote(adapter, segment, info.index, note)}
      onClose={onClose}
    />
  );
}

function RowNote(props: IRowActionProps): React.ReactElement {
  const [editing, setEditing] = useState<IRow | null>(null);
  const editRef = useRestoreFocus(editing !== null);
  if (editing) {
    return (
      <EditingNote
        {...props}
        frozen={editing}
        onClose={() => setEditing(null)}
      />
    );
  }
  const edit = { buttonRef: editRef, onClick: () => setEditing(props.row) };
  return (
    <>
      <p className={Classes.panelNote}>{props.row.info.note ?? ''}</p>
      <ButtonRow buttons={[editSpec(props, edit), removeSpec(props)]} />
    </>
  );
}

function HighlightRow(props: IRowProps): React.ReactElement {
  const meta = rowMeta(props.deps, props.adapter, props.row, props.entry);
  return (
    <li className={Classes.panelItem}>
      <RowTitle {...props} meta={meta} />
      <span className={Classes.panelMeta}>{meta}</span>
      <RowNote {...props} meta={meta} />
    </li>
  );
}

interface IListProps {
  readonly deps: IPanelDeps;
  readonly adapter: IDocumentAdapter;
  onRemoved(): void;
}

export function HighlightList({
  rows,
  ...rest
}: IListProps & { rows: readonly IRow[] }): React.ReactElement {
  const palette = rest.deps.palette();
  return (
    <ul className={Classes.panelList}>
      {rows.map(row => (
        <HighlightRow
          key={row.key}
          row={row}
          entry={palette.find(entry => entry.name === row.info.color)}
          {...rest}
        />
      ))}
    </ul>
  );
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
