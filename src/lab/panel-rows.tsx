import React, { useEffect, useRef, useState } from 'react';
import type { IPaletteEntry } from '../core';
import { Classes } from './constants';
import { NoteEditor } from './note-editor';
import { ButtonRow, IButtonSpec } from './panel-controls';
import type { IRow } from './panel-data';
import type { IPanelDeps } from './panel-deps';
import { jumpTo } from './panel-navigation';
import type { IListProps } from './panel-orphans';
import { useRemovalFocus } from './panel-focus';
import { removeRow, saveRowNote } from './panel-operations';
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
    if (await removeRow(deps, adapter, row)) {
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

interface ISavedNote {
  readonly from: string | null;
  readonly text: string;
}

function EditingNote(
  props: IRowProps & {
    frozen: IRow;
    onClose(): void;
    onSaved(note: string): void;
  }
): React.ReactElement {
  const { deps, adapter, frozen, onClose, onSaved } = props;
  return (
    <NoteEditor
      trans={deps.trans}
      initial={frozen.info.note ?? ''}
      onSave={note => saveRowNote(deps, adapter, frozen, note)}
      onSaved={onSaved}
      onFailure={error => deps.actions.notifyFailure(error)}
      onClose={onClose}
    />
  );
}

function useRowEditing(note: string | null) {
  const [editing, setEditing] = useState<IRow | null>(null);
  const [saved, setSaved] = useState<ISavedNote | null>(null);
  const editRef = useRestoreFocus(editing !== null);
  return {
    editing,
    editRef,
    shown: saved && saved.from === note ? saved.text : note,
    start: (row: IRow): void => setEditing(row),
    stop: (): void => setEditing(null),
    finish: (text: string): void => {
      setSaved({ from: editing?.info.note ?? null, text });
      setEditing(null);
    }
  };
}

function RowNote(props: IRowActionProps): React.ReactElement {
  const edit = useRowEditing(props.row.info.note);
  if (edit.editing) {
    const { editing: frozen, stop: onClose, finish: onSaved } = edit;
    return <EditingNote {...props} {...{ frozen, onClose, onSaved }} />;
  }
  const spec = {
    buttonRef: edit.editRef,
    onClick: () => edit.start(props.row)
  };
  return (
    <>
      <p className={Classes.panelNote}>{edit.shown ?? ''}</p>
      <ButtonRow buttons={[editSpec(props, spec), removeSpec(props)]} />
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

function entryFor(
  palette: readonly IPaletteEntry[],
  { info }: IRow
): IPaletteEntry | undefined {
  return palette.find(entry => entry.name === info.color);
}

export function HighlightList({
  rows,
  ...rest
}: IListProps & { rows: readonly IRow[] }): React.ReactElement {
  const palette = rest.deps.palette();
  const [list, removed] = useRemovalFocus(rows.length, rest.onRemoved);
  return (
    <ul className={Classes.panelList} ref={list}>
      {rows.map((row, index) => (
        <HighlightRow
          key={row.key}
          row={row}
          entry={entryFor(palette, row)}
          {...rest}
          onRemoved={() => removed(index)}
        />
      ))}
    </ul>
  );
}
