import type { TranslationBundle } from '@jupyterlab/translation';
import React from 'react';
import { Classes, NOTE_FIELD_ROWS } from './constants';
import { keyIntent } from './keys';
import {
  IEditorProps,
  keyAction,
  NoteDraft,
  useConfirmFocus,
  useNoteDraft
} from './note-draft';
import { changedMessage } from './note-save';
import { ButtonRow, IButtonSpec } from './panel-controls';

function onEditorKey(state: NoteDraft) {
  return (event: React.KeyboardEvent): void => {
    const intent = keyIntent(event);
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

function confirmButtons(
  { trans, onClose }: IEditorProps,
  state: NoteDraft,
  keep: React.RefObject<HTMLButtonElement>
): IButtonSpec[] {
  return [
    {
      id: 'keep',
      label: trans.__('Keep editing'),
      buttonRef: keep,
      onClick: () => state.setConfirming(false)
    },
    {
      id: 'discard',
      label: trans.__('Discard'),
      disabled: state.saving,
      onClick: onClose
    }
  ];
}

function editButtons({ trans }: IEditorProps, state: NoteDraft): IButtonSpec[] {
  const disabled = state.saving;
  const save = () => void state.save();
  return [
    { id: 'save', label: trans.__('Save'), disabled, onClick: save },
    { id: 'cancel', label: trans.__('Cancel'), disabled, onClick: state.cancel }
  ];
}

function editorButtons(
  props: IEditorProps,
  state: NoteDraft,
  keep: React.RefObject<HTMLButtonElement>
): IButtonSpec[] {
  return state.confirming
    ? confirmButtons(props, state, keep)
    : editButtons(props, state);
}

function Notices({
  trans,
  state
}: {
  trans: TranslationBundle;
  state: NoteDraft;
}): React.ReactElement | null {
  if (state.confirming) {
    return (
      <p role="alert" className={Classes.panelMeta}>
        {trans.__('Discard your changes?')}
      </p>
    );
  }
  return state.changed ? (
    <p role="alert" className={Classes.panelMeta}>
      {changedMessage(trans)}
    </p>
  ) : null;
}

interface IFieldProps {
  readonly trans: TranslationBundle;
  readonly state: NoteDraft;
  readonly field: React.RefObject<HTMLTextAreaElement>;
}

function NoteField(props: IFieldProps): React.ReactElement {
  const { trans, state, field } = props;
  return (
    <textarea
      ref={field}
      autoFocus
      rows={NOTE_FIELD_ROWS}
      value={state.draft}
      readOnly={state.saving}
      aria-label={trans.__('Note')}
      placeholder={trans.__('Write a note in markdown')}
      onChange={event => state.edit(event.target.value)}
    />
  );
}

export function NoteEditor(props: IEditorProps): React.ReactElement {
  const { trans } = props;
  const state = useNoteDraft(props);
  const { field, keep } = useConfirmFocus(state.confirming);
  return (
    <div
      className={Classes.panelEditor}
      aria-busy={state.saving}
      onKeyDown={onEditorKey(state)}
    >
      <NoteField trans={trans} state={state} field={field} />
      <Notices trans={trans} state={state} />
      <ButtonRow buttons={editorButtons(props, state, keep)} />
    </div>
  );
}
