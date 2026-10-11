import React, { MutableRefObject, useEffect, useRef, useState } from 'react';
import { INoteLinkTarget, IPaletteEntry, linksOf } from '../core';
import { Classes } from './constants';
import { ButtonRow, IButtonSpec } from './controls';
import { NoteEditor } from './note-editor';
import type { IRow } from './panel-data';
import type { IPanelDeps } from './panel-deps';
import { removeRow, saveRowNote } from './panel-operations';
import type { IDocumentAdapter } from './sources';

export interface IRowProps {
  readonly deps: IPanelDeps;
  readonly adapter: IDocumentAdapter;
  readonly row: IRow;
  readonly entry: IPaletteEntry | undefined;
  readonly gone: boolean;
  readonly meta: string;
  onRemoved(): void;
  onEditing(key: string, row: IRow | null): void;
}

function editSpec(
  { deps, row, meta }: IRowProps,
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

function removeSpec(props: IRowProps): IButtonSpec {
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

function usePinned(
  key: string,
  editing: IRow | null,
  onEditing: IRowProps['onEditing']
): void {
  const pinned = useRef(false);
  useEffect(() => {
    if (editing || pinned.current) {
      pinned.current = editing !== null;
      onEditing(key, editing);
    }
  }, [editing]);
  useEffect(() => () => unpin(pinned, key, onEditing), []);
}

function unpin(
  pinned: MutableRefObject<boolean>,
  key: string,
  onEditing: IRowProps['onEditing']
): void {
  if (pinned.current) {
    onEditing(key, null);
  }
}

function LinkItem({ link }: { link: INoteLinkTarget }): React.ReactElement {
  return (
    <li>
      <a href={link.url} target="_blank" rel="noopener noreferrer">
        {link.text}
      </a>
    </li>
  );
}

function NoteLinks({
  deps,
  note
}: {
  deps: IPanelDeps;
  note: string;
}): React.ReactElement | null {
  const links = linksOf(note);
  const name = deps.trans.__('Links in this note');
  return links.length === 0 ? null : (
    <div className={Classes.panelLinks} role="group" aria-label={name}>
      <ul>
        {links.map((link, index) => (
          <LinkItem key={`${index}:${link.url}`} link={link} />
        ))}
      </ul>
    </div>
  );
}

interface IEditingProps {
  readonly frozen: IRow;
  onClose(): void;
  onSaved(note: string): void;
}

function EditingNote(props: IRowProps & IEditingProps): React.ReactElement {
  const { deps, adapter, frozen, meta, onClose, onSaved } = props;
  return (
    <NoteEditor
      trans={deps.trans}
      label={deps.trans.__('%1, %2', frozen.info.text, meta)}
      initial={frozen.info.note ?? ''}
      onSave={note => saveRowNote(deps, adapter, frozen, note)}
      onSaved={onSaved}
      onFailure={error => deps.actions.notifyFailure(error)}
      onClose={onClose}
    />
  );
}

export function RowNote(props: IRowProps): React.ReactElement {
  const { row, onEditing } = props;
  const edit = useRowEditing(row.info.note);
  usePinned(row.key, edit.editing, onEditing);
  if (edit.editing) {
    const { editing: frozen, stop: onClose, finish: onSaved } = edit;
    return <EditingNote {...props} {...{ frozen, onClose, onSaved }} />;
  }
  const spec = { buttonRef: edit.editRef, onClick: () => edit.start(row) };
  return (
    <>
      <p className={Classes.panelNote}>{edit.shown ?? ''}</p>
      <NoteLinks deps={props.deps} note={edit.shown ?? ''} />
      <ButtonRow buttons={[editSpec(props, spec), removeSpec(props)]} />
    </>
  );
}
