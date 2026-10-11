import type { TranslationBundle } from '@jupyterlab/translation';
import { IPaletteEntry, linksOf } from '../core';
import { Classes, NOTE_FIELD_ROWS } from './constants';
import { changedMessage } from './messages';
import { buildAnchor } from './note-links';
import { SwatchGroup } from './popover-swatches';
import { create } from './ui';

export function button(
  label: string,
  className: string,
  onClick: () => void
): HTMLButtonElement {
  const element = create('button', className, { type: 'button' });
  element.textContent = label;
  element.addEventListener('click', onClick);
  return element;
}

function buildField(
  trans: TranslationBundle,
  note: string
): HTMLTextAreaElement {
  const field = create('textarea', Classes.popoverField, {
    rows: String(NOTE_FIELD_ROWS),
    'aria-label': trans.__('Note'),
    placeholder: trans.__('Write a note in markdown')
  });
  field.value = note;
  return field;
}

function buildRoot(trans: TranslationBundle): HTMLElement {
  return create('div', Classes.popover, {
    role: 'dialog',
    'aria-modal': 'false',
    'aria-label': trans.__('Highlight note')
  });
}

function buildNotice(trans: TranslationBundle): HTMLElement {
  const notice = create('p', Classes.popoverNotice, { role: 'alert' });
  notice.textContent = changedMessage(trans);
  notice.hidden = true;
  return notice;
}

export interface IConfirmParts {
  readonly box: HTMLElement;
  readonly buttons: HTMLButtonElement[];
}

function buttonGroup(
  label: string,
  buttons: readonly HTMLButtonElement[]
): HTMLElement {
  const group = create('div', '', { role: 'group', 'aria-label': label });
  group.append(...buttons);
  return group;
}

function buildConfirm(
  trans: TranslationBundle,
  onKeep: () => void,
  onDiscard: () => void
): IConfirmParts {
  const question = trans.__('Discard your changes?');
  const text = create('span', '', { role: 'alert' });
  text.textContent = question;
  const buttons = [
    button(trans.__('Keep editing'), '', onKeep),
    button(trans.__('Discard'), Classes.popoverDanger, onDiscard)
  ];
  const box = create('div', Classes.popoverConfirm);
  box.hidden = true;
  box.append(text, buttonGroup(question, buttons));
  return { box, buttons };
}

export interface IViewHandlers {
  save(): void;
  remove(): void;
  cancel(): void;
  pick(color: string): void;
}

export interface IPartsOptions {
  readonly trans: TranslationBundle;
  readonly palette: readonly IPaletteEntry[];
  readonly note: string;
  readonly canRemove: boolean;
  readonly handlers: IViewHandlers;
}

function buildStatus(): HTMLElement {
  return create('p', Classes.popoverStatus, { role: 'status' });
}

function buildLinks(trans: TranslationBundle, note: string): HTMLElement {
  const group = create('div', Classes.popoverLinks, {
    role: 'group',
    'aria-label': trans.__('Links in this note')
  });
  const list = create('ul', '');
  list.append(
    ...linksOf(note).map(link => {
      const item = create('li', '');
      item.append(buildAnchor(link));
      return item;
    })
  );
  group.append(list);
  group.hidden = list.childElementCount === 0;
  return group;
}

export interface IPartsCallbacks {
  keep(): void;
  discard(): void;
  edited(): void;
}

export interface IPopoverParts {
  readonly root: HTMLElement;
  readonly swatches: SwatchGroup;
  readonly field: HTMLTextAreaElement;
  readonly confirm: IConfirmParts;
  readonly notice: HTMLElement;
  readonly status: HTMLElement;
  readonly actions: HTMLButtonElement[];
}

function buildActions(options: IPartsOptions): HTMLButtonElement[] {
  const { trans, handlers, canRemove } = options;
  const save = button(trans.__('Save'), Classes.popoverPrimary, () =>
    handlers.save()
  );
  const cancel = button(trans.__('Cancel'), '', () => handlers.cancel());
  const remove = button(
    trans.__('Remove highlight'),
    Classes.popoverDanger,
    () => handlers.remove()
  );
  return [save, cancel, ...(canRemove ? [remove] : [])];
}

export function assembleParts(
  options: IPartsOptions,
  callbacks: IPartsCallbacks
): IPopoverParts {
  const { trans, handlers } = options;
  const swatches = new SwatchGroup(trans, options.palette, handlers.pick);
  const field = buildField(trans, options.note);
  field.addEventListener('input', callbacks.edited);
  const confirm = buildConfirm(trans, callbacks.keep, callbacks.discard);
  const notice = buildNotice(trans);
  const actions = buildActions(options);
  const row = create('div', Classes.popoverActions);
  row.append(...actions);
  const root = buildRoot(trans);
  const status = buildStatus();
  const links = buildLinks(trans, options.note);
  root.append(swatches.element, field, links, notice, confirm.box, status, row);
  return { root, swatches, field, confirm, notice, status, actions };
}
