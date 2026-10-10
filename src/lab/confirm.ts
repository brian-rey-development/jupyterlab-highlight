import { Dialog, showDialog } from '@jupyterlab/apputils';
import type { TranslationBundle } from '@jupyterlab/translation';

const CANCEL_BUTTON_INDEX = 0;

export interface IConfirmText {
  readonly title: string;
  readonly body: string;
  readonly accept: string;
}

export async function confirm(text: IConfirmText): Promise<boolean> {
  const result = await showDialog({
    title: text.title,
    body: text.body,
    buttons: [Dialog.cancelButton(), Dialog.warnButton({ label: text.accept })],
    defaultButton: CANCEL_BUTTON_INDEX
  });
  return result.button.accept;
}

export function noteLossText(trans: TranslationBundle): IConfirmText {
  return {
    title: trans.__('Remove highlight and note?'),
    body: trans.__(
      'The note attached to this highlight will be deleted too. You can undo this in the editor.'
    ),
    accept: trans.__('Remove')
  };
}

export function deleteNoteText(trans: TranslationBundle): IConfirmText {
  return {
    title: trans.__('Delete note?'),
    body: trans.__(
      'The note will be deleted. You can undo this in the editor.'
    ),
    accept: trans.__('Delete')
  };
}

export function replaceFileText(
  trans: TranslationBundle,
  path: string
): IConfirmText {
  return {
    title: trans.__('Replace existing file?'),
    body: trans.__('%1 already exists. Replace it with the new sheet?', path),
    accept: trans.__('Replace')
  };
}
