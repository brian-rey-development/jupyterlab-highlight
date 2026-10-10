import type { TranslationBundle } from '@jupyterlab/translation';
import React, { useEffect, useRef, useState } from 'react';
import { Classes, NOTE_FIELD_ROWS } from './constants';
import { keyIntent } from './keys';
import type { ButtonId } from './ui-constants';

export interface IButtonSpec {
  readonly id: ButtonId;
  readonly label: string;
  readonly name?: string;
  readonly disabled?: boolean;
  readonly buttonRef?: React.Ref<HTMLButtonElement>;
  onClick(): void;
}

function SpecButton(spec: IButtonSpec): React.ReactElement {
  return (
    <button
      ref={spec.buttonRef}
      type="button"
      aria-label={spec.name}
      disabled={spec.disabled}
      onClick={spec.onClick}
    >
      {spec.label}
    </button>
  );
}

export function ButtonRow({
  buttons
}: {
  buttons: readonly IButtonSpec[];
}): React.ReactElement {
  return (
    <div className={Classes.panelButtons}>
      {buttons.map(spec => (
        <SpecButton key={spec.id} {...spec} />
      ))}
    </div>
  );
}

interface IChipProps {
  readonly label: string;
  readonly pressed: boolean;
  onClick(): void;
}

export function Chip({
  label,
  pressed,
  onClick
}: IChipProps): React.ReactElement {
  return (
    <button
      type="button"
      className={Classes.panelChip}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

interface IEditorProps {
  readonly trans: TranslationBundle;
  readonly initial: string;
  onSave(note: string): Promise<boolean>;
  onClose(): void;
}

interface IFocusTargets {
  readonly field: React.RefObject<HTMLTextAreaElement>;
  readonly keep: React.RefObject<HTMLButtonElement>;
}

function useConfirmFocus(confirming: boolean): IFocusTargets {
  const field = useRef<HTMLTextAreaElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (confirming) {
      keep.current?.focus();
    } else if (wasConfirming.current) {
      field.current?.focus();
    }
    wasConfirming.current = confirming;
  }, [confirming]);
  return { field, keep };
}

function useSave(draft: string, { onSave, onClose }: IEditorProps) {
  const [saving, setSaving] = useState(false);
  const save = async (): Promise<void> => {
    if (saving) {
      return;
    }
    setSaving(true);
    const saved = await onSave(draft);
    setSaving(false);
    if (saved) {
      onClose();
    }
  };
  return { saving, save };
}

function useCancel(props: IEditorProps, draft: string, saving: boolean) {
  const [confirming, setConfirming] = useState(false);
  const cancel = (): void => {
    if (saving) {
      return;
    }
    if (confirming) {
      setConfirming(false);
    } else if (draft === props.initial) {
      props.onClose();
    } else {
      setConfirming(true);
    }
  };
  return { confirming, setConfirming, cancel };
}

function useNoteDraft(props: IEditorProps) {
  const [draft, setDraft] = useState(props.initial);
  const { saving, save } = useSave(draft, props);
  const leave = useCancel(props, draft, saving);
  const edit = (value: string): void => {
    setDraft(value);
    leave.setConfirming(false);
  };
  return { draft, edit, saving, save, ...leave };
}

type NoteDraft = ReturnType<typeof useNoteDraft>;

function onEditorKey(state: NoteDraft) {
  return (event: React.KeyboardEvent): void => {
    const intent = keyIntent(event);
    if (intent === null) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (intent === 'cancel') {
      state.cancel();
    } else if (!state.confirming) {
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

function DiscardNotice({
  trans
}: {
  trans: TranslationBundle;
}): React.ReactElement {
  return (
    <p role="alert" className={Classes.panelMeta}>
      {trans.__('Discard your changes?')}
    </p>
  );
}

export function NoteEditor(props: IEditorProps): React.ReactElement {
  const { trans } = props;
  const state = useNoteDraft(props);
  const { field, keep } = useConfirmFocus(state.confirming);
  return (
    <div className={Classes.panelEditor} onKeyDown={onEditorKey(state)}>
      <textarea
        ref={field}
        autoFocus
        rows={NOTE_FIELD_ROWS}
        value={state.draft}
        aria-label={trans.__('Note')}
        onChange={event => state.edit(event.target.value)}
      />
      {state.confirming && <DiscardNotice trans={trans} />}
      <ButtonRow buttons={editorButtons(props, state, keep)} />
    </div>
  );
}
