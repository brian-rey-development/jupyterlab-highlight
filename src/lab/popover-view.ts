import type { TranslationBundle } from '@jupyterlab/translation';
import { IDisposable } from '@lumino/disposable';
import type { IPaletteEntry } from '../core';
import { ATTENTION_DURATION_MS, Classes, NOTE_FIELD_ROWS } from './constants';
import { keyIntent } from './keys';
import { SwatchGroup } from './popover-swatches';
import { Timer } from './timer';
import { create, focusSoon } from './ui';

export interface IViewHandlers {
  save(): void;
  remove(): void;
  cancel(): void;
  pick(color: string): void;
}

export interface IViewOptions {
  readonly trans: TranslationBundle;
  readonly palette: readonly IPaletteEntry[];
  readonly color: string;
  readonly note: string;
  readonly canRemove: boolean;
  readonly handlers: IViewHandlers;
}

function button(
  label: string,
  className: string,
  onClick: () => void
): HTMLButtonElement {
  const element = create('button', className, { type: 'button' });
  element.textContent = label;
  element.addEventListener('click', onClick);
  return element;
}

function buildField(options: IViewOptions): HTMLTextAreaElement {
  const field = create('textarea', Classes.popoverField, {
    rows: String(NOTE_FIELD_ROWS),
    'aria-label': options.trans.__('Note'),
    placeholder: options.trans.__('Write a note in markdown')
  });
  field.value = options.note;
  return field;
}

function buildRoot(trans: TranslationBundle): HTMLElement {
  return create('div', Classes.popover, {
    role: 'dialog',
    'aria-modal': 'false',
    'aria-label': trans.__('Highlight note')
  });
}

export class PopoverView implements IDisposable {
  readonly root: HTMLElement;
  private readonly _field: HTMLTextAreaElement;
  private readonly _swatches: SwatchGroup;
  private readonly _confirm: HTMLElement;
  private readonly _confirmButtons: HTMLButtonElement[];
  private readonly _guarded: HTMLButtonElement[];
  private readonly _timer = new Timer();
  private _discard: (() => void) | null = null;
  private _color: string;
  private _busy = false;
  private _disposed = false;

  constructor(private readonly _options: IViewOptions) {
    const { trans, handlers } = _options;
    this._color = _options.color;
    this.root = buildRoot(trans);
    this._swatches = new SwatchGroup(trans, _options.palette, handlers.pick);
    this._field = buildField(_options);
    this._field.addEventListener('input', () => this._dismissConfirm());
    this._confirmButtons = this._buildConfirmButtons();
    this._confirm = this._buildConfirm();
    this._guarded = this._buildButtons();
    this.root.append(
      this._swatches.element,
      this._field,
      this._confirm,
      this._buildActions()
    );
    this.root.addEventListener('keydown', event => this._onKeyDown(event));
    this.setColor(_options.color);
  }

  get note(): string {
    return this._field.value;
  }

  get color(): string {
    return this._color;
  }

  get isDirty(): boolean {
    const { note, color } = this._options;
    return this._field.value !== note || this._color !== color;
  }

  get isAskingDiscard(): boolean {
    return !this._confirm.hidden;
  }

  get isBusy(): boolean {
    return this._busy;
  }

  get isDisposed(): boolean {
    return this._disposed;
  }

  focus(): void {
    this._field.focus();
  }

  setColor(color: string): void {
    this._color = color;
    this._swatches.select(color);
    this._dismissConfirm();
  }

  setBusy(busy: boolean): void {
    this._busy = busy;
    [...this._guarded, ...this._confirmButtons].forEach(
      element => (element.disabled = busy)
    );
    if (!busy && document.activeElement === document.body) {
      this.focus();
    }
  }

  pulse(): void {
    this.root.classList.add(Classes.attention);
    this._timer.start(
      () => this.root.classList.remove(Classes.attention),
      ATTENTION_DURATION_MS
    );
  }

  attention(): void {
    this.pulse();
    focusSoon(this._field);
  }

  askDiscard(onDiscard: () => void): void {
    if (this._busy) {
      return;
    }
    this._discard = onDiscard;
    this._confirm.hidden = false;
    this._confirm.querySelector('button')?.focus();
  }

  keepEditing(): void {
    this._dismissConfirm();
    this.focus();
  }

  dispose(): void {
    this._disposed = true;
    this._timer.dispose();
    this.root.remove();
  }

  private _dismissConfirm(): void {
    this._discard = null;
    this._confirm.hidden = true;
  }

  private _buildConfirmButtons(): HTMLButtonElement[] {
    const { trans } = this._options;
    return [
      button(trans.__('Keep editing'), '', () => this.keepEditing()),
      button(trans.__('Discard'), Classes.popoverDanger, () => {
        if (!this._busy) {
          this._discard?.();
        }
      })
    ];
  }

  private _buildConfirm(): HTMLElement {
    const { trans } = this._options;
    const box = create('div', Classes.popoverConfirm, { role: 'alert' });
    const text = create('span', '');
    text.textContent = trans.__('Discard your changes?');
    box.hidden = true;
    box.append(text, ...this._confirmButtons);
    return box;
  }

  private _buildButtons(): HTMLButtonElement[] {
    const { trans, handlers, canRemove } = this._options;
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

  private _buildActions(): HTMLElement {
    const actions = create('div', Classes.popoverActions);
    actions.append(...this._guarded);
    return actions;
  }

  private _onKeyDown(event: KeyboardEvent): void {
    const intent = keyIntent(event);
    if (intent === null) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const { handlers } = this._options;
    if (this._busy) {
      return;
    }
    if (intent === 'cancel') {
      handlers.cancel();
    } else {
      handlers.save();
    }
  }
}
