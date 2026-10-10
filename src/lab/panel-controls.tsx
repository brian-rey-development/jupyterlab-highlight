import type { TranslationBundle } from '@jupyterlab/translation';
import React, { useState } from 'react';
import { Classes, NOTE_FIELD_ROWS } from './constants';
import { keyIntent } from './dom';

export interface IButtonSpec {
  readonly id: string;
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

function useConfirmedCancel(dirty: boolean, onClose: () => void) {
  const [confirming, setConfirming] = useState(false);
  const cancel = (): void => {
    if (dirty && !confirming) {
      setConfirming(true);
    } else {
      onClose();
    }
  };
  return { confirming, setConfirming, cancel };
}

function keyHandler(cancel: () => void, save: () => void) {
  return (event: React.KeyboardEvent): void => {
    const intent = keyIntent(event);
    if (intent === null) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    (intent === 'cancel' ? cancel : save)();
  };
}

function useNoteDraft({ initial, onSave, onClose }: IEditorProps) {
  const [draft, setDraft] = useState(initial);
  const leave = useConfirmedCancel(draft !== initial, onClose);
  const save = async (): Promise<void> => {
    if (await onSave(draft)) {
      onClose();
    }
  };
  const onKeyDown = keyHandler(leave.cancel, () => void save());
  return { draft, setDraft, save, onKeyDown, ...leave };
}

function editorButtons(
  { trans, onClose }: IEditorProps,
  state: ReturnType<typeof useNoteDraft>
): IButtonSpec[] {
  if (state.confirming) {
    const keep = () => state.setConfirming(false);
    return [
      { id: 'keep', label: trans.__('Keep editing'), onClick: keep },
      { id: 'discard', label: trans.__('Discard'), onClick: onClose }
    ];
  }
  const save = () => void state.save();
  return [
    { id: 'save', label: trans.__('Save'), onClick: save },
    { id: 'cancel', label: trans.__('Cancel'), onClick: state.cancel }
  ];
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
  return (
    <div className={Classes.panelEditor} onKeyDown={state.onKeyDown}>
      <textarea
        autoFocus
        rows={NOTE_FIELD_ROWS}
        value={state.draft}
        aria-label={trans.__('Note')}
        onChange={event => state.setDraft(event.target.value)}
      />
      {state.confirming && <DiscardNotice trans={trans} />}
      <ButtonRow buttons={editorButtons(props, state)} />
    </div>
  );
}
