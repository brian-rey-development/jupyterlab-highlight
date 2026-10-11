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

function withUndoHint(
  trans: TranslationBundle,
  body: string,
  isNotebook: boolean
): string {
  return isNotebook
    ? `${body} ${trans.__('You can undo this in the editor.')}`
    : body;
}

/** Only notebooks promise an undo, the Markdown viewer has none. */
export function noteLossText(
  trans: TranslationBundle,
  isNotebook: boolean
): IConfirmText {
  const body = trans.__(
    'The note attached to this highlight will be deleted too.'
  );
  return {
    title: trans.__('Remove highlight and note?'),
    body: withUndoHint(trans, body, isNotebook),
    accept: trans.__('Remove')
  };
}

export function deleteNoteText(
  trans: TranslationBundle,
  isNotebook: boolean
): IConfirmText {
  const body = trans.__('The note will be deleted.');
  return {
    title: trans.__('Delete note?'),
    body: withUndoHint(trans, body, isNotebook),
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
