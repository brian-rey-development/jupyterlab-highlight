import type { TranslationBundle } from '@jupyterlab/translation';
import React from 'react';
import { Classes, NOTE_FIELD_ROWS } from './constants';
import { ButtonRow, IButtonSpec } from './controls';
import { keyIntent } from './keys';
import { changedMessage } from './messages';
import {
  IEditorProps,
  keyAction,
  NoteDraft,
  useConfirmFocus,
  useNoteDraft,
  useSaveFocus
} from './note-draft';

function onEditorKey(state: NoteDraft) {
  return (event: React.KeyboardEvent): void => {
    const intent = keyIntent(event.nativeEvent);
    if (intent === null) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const action = keyAction(intent, state.confirming);
    if (action === 'cancel') {
      state.cancel();
    } else if (action === 'save') {
      void state.save();
    }
  };
}

interface INamed {
  readonly trans: TranslationBundle;
  readonly label: string;
}

function keepSpec(
  { trans, label }: INamed,
  state: NoteDraft,
  buttonRef: React.RefObject<HTMLButtonElement>
): IButtonSpec {
  return {
    id: 'keep',
    label: trans.__('Keep editing'),
    name: trans.__('Keep editing the note on %1', label),
    buttonRef,
    onClick: () => state.setConfirming(false)
  };
}

function discardSpec(
  { trans, label }: INamed,
  state: NoteDraft,
  onClick: () => void
): IButtonSpec {
  return {
    id: 'discard',
    label: trans.__('Discard'),
    name: trans.__('Discard changes to the note on %1', label),
    disabled: state.saving,
    onClick
  };
}

function saveSpec({ trans, label }: INamed, state: NoteDraft): IButtonSpec {
  return {
    id: 'save',
    label: trans.__('Save'),
    name: trans.__('Save the note on %1', label),
    disabled: state.saving,
    onClick: () => void state.save()
  };
}

function cancelSpec({ trans, label }: INamed, state: NoteDraft): IButtonSpec {
  return {
    id: 'cancel',
    label: trans.__('Cancel'),
    name: trans.__('Cancel editing the note on %1', label),
    disabled: state.saving,
    onClick: state.cancel
  };
}

function editorButtons(
  props: IEditorProps,
  state: NoteDraft,
  keep: React.RefObject<HTMLButtonElement>
): IButtonSpec[] {
  return state.confirming
    ? [keepSpec(props, state, keep), discardSpec(props, state, props.onClose)]
    : [saveSpec(props, state), cancelSpec(props, state)];
}

function Notices({
  trans,
  state
}: {
  trans: TranslationBundle;
  state: NoteDraft;
}): React.ReactElement {
  if (state.confirming) {
    return (
      <p role="alert" className={Classes.panelMeta}>
        {trans.__('Discard your changes?')}
      </p>
    );
  }
  return (
    <p role="alert" className={Classes.panelMeta}>
      {state.changed ? changedMessage(trans) : ''}
    </p>
  );
}

function Status({
  trans,
  saving
}: {
  trans: TranslationBundle;
  saving: boolean;
}): React.ReactElement {
  return (
    <p role="status" className={Classes.panelMeta}>
      {saving ? trans.__('Saving...') : ''}
    </p>
  );
}

interface IFieldProps {
  readonly trans: TranslationBundle;
  readonly label: string;
  readonly state: NoteDraft;
  readonly field: React.RefObject<HTMLTextAreaElement>;
}

function NoteField({ trans, label, state, field }: IFieldProps) {
  return (
    <textarea
      ref={field}
      autoFocus
      rows={NOTE_FIELD_ROWS}
      value={state.draft}
      readOnly={state.saving}
      aria-label={trans.__('Note on %1', label)}
      placeholder={trans.__('Write a note in markdown')}
      onChange={event => state.edit(event.target.value)}
    />
  );
}

export function NoteEditor(props: IEditorProps): React.ReactElement {
  const { trans, label } = props;
  const state = useNoteDraft(props);
  const { field, keep } = useConfirmFocus(state.confirming);
  useSaveFocus(state.saving, field);
  return (
    <div
      className={Classes.panelEditor}
      role="group"
      aria-label={trans.__('Note editor for %1', label)}
      aria-busy={state.saving}
      onKeyDown={onEditorKey(state)}
    >
      <NoteField trans={trans} label={label} state={state} field={field} />
      <Notices trans={trans} state={state} />
      <Status trans={trans} saving={state.saving} />
      <ButtonRow buttons={editorButtons(props, state, keep)} />
    </div>
  );
}
