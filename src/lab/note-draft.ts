import type { TranslationBundle } from '@jupyterlab/translation';
import { RefObject, useEffect, useRef, useState } from 'react';
import { KeyIntent } from './keys';
import type { SaveResult } from './note-save';
import { isIdle } from './ui';

export interface IEditorProps {
  readonly trans: TranslationBundle;
  /** Names the highlight the editor belongs to, for assistive technology. */
  readonly label: string;
  readonly initial: string;
  onSave(note: string): Promise<SaveResult>;
  onSaved(note: string): void;
  onClose(): void;
  onFailure(error: unknown): void;
}

type EditorKey = 'cancel' | 'save';

export function keyAction(
  intent: KeyIntent,
  confirming: boolean
): EditorKey | null {
  if (intent === 'cancel') {
    return 'cancel';
  }
  return confirming ? null : 'save';
}

export async function attemptSave(
  save: () => Promise<SaveResult>,
  onFailure: (error: unknown) => void
): Promise<SaveResult> {
  try {
    return await save();
  } catch (error) {
    onFailure(error);
    return 'rejected';
  }
}

interface IFocusTargets {
  readonly field: RefObject<HTMLTextAreaElement>;
  readonly keep: RefObject<HTMLButtonElement>;
}

export function useConfirmFocus(confirming: boolean): IFocusTargets {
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

export function useSaveFocus(
  saving: boolean,
  field: RefObject<HTMLTextAreaElement>
): void {
  const wasSaving = useRef(false);
  useEffect(() => {
    if (wasSaving.current && !saving && isIdle()) {
      field.current?.focus();
    }
    wasSaving.current = saving;
  }, [saving, field]);
}

async function submit(props: IEditorProps, draft: string): Promise<boolean> {
  const result = await attemptSave(() => props.onSave(draft), props.onFailure);
  if (result === 'saved') {
    props.onSaved(draft);
  }
  return result === 'changed';
}

function useSave(draft: string, props: IEditorProps) {
  const [saving, setSaving] = useState(false);
  const [changed, setChanged] = useState(false);
  const running = useRef(false);
  const save = async (): Promise<void> => {
    if (running.current) {
      return;
    }
    running.current = true;
    setSaving(true);
    try {
      setChanged(await submit(props, draft));
    } finally {
      running.current = false;
      setSaving(false);
    }
  };
  return { saving, changed, setChanged, save };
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

export function useNoteDraft(props: IEditorProps) {
  const [draft, setDraft] = useState(props.initial);
  const saver = useSave(draft, props);
  const leave = useCancel(props, draft, saver.saving);
  const edit = (value: string): void => {
    setDraft(value);
    saver.setChanged(false);
    leave.setConfirming(false);
  };
  return { draft, edit, ...saver, ...leave };
}

export type NoteDraft = ReturnType<typeof useNoteDraft>;
