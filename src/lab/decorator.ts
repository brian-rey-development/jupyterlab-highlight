import type { TranslationBundle } from '@jupyterlab/translation';
import {
  COLOR_CLASS_PREFIX,
  HAS_NOTE_CLASS,
  IPaletteEntry,
  MISSING_NOTE_CLASS
} from '../core';
import { Classes } from './constants';
import type { Decorator } from './hosts';

export interface IDecoratorDeps {
  readonly trans: TranslationBundle;
  palette(): readonly IPaletteEntry[];
  defaultColor(): string;
}

function colorLabel(
  mark: HTMLElement,
  { palette, defaultColor }: IDecoratorDeps
): string {
  const named = Array.from(mark.classList).find(name =>
    name.startsWith(COLOR_CLASS_PREFIX)
  );
  const color = named ? named.slice(COLOR_CLASS_PREFIX.length) : defaultColor();
  return palette().find(entry => entry.name === color)?.label ?? color;
}

function noteState(trans: TranslationBundle, mark: HTMLElement): string[] {
  if (mark.classList.contains(HAS_NOTE_CLASS)) {
    return [trans.__('has note')];
  }
  return mark.classList.contains(MISSING_NOTE_CLASS)
    ? [trans.__('note missing')]
    : [];
}

function accessibleName(mark: HTMLElement, deps: IDecoratorDeps): string {
  const { trans } = deps;
  const parts = [
    mark.textContent?.trim() ?? '',
    colorLabel(mark, deps),
    ...noteState(trans, mark)
  ];
  return parts.reduce((all, part) => trans.__('%1, %2', all, part));
}

function titleMissingNote(mark: HTMLElement, trans: TranslationBundle): void {
  if (mark.classList.contains(MISSING_NOTE_CLASS)) {
    mark.setAttribute('title', trans.__('Note missing'));
  } else {
    mark.removeAttribute('title');
  }
}

function decorate(mark: HTMLElement, deps: IDecoratorDeps): void {
  const holdsLink = mark.querySelector('a') !== null;
  mark.classList.add(Classes.interactive);
  mark.setAttribute('tabindex', '0');
  mark.setAttribute('role', holdsLink ? 'group' : 'button');
  mark.setAttribute('aria-roledescription', deps.trans.__('highlight'));
  mark.setAttribute('aria-label', accessibleName(mark, deps));
  titleMissingNote(mark, deps.trans);
}

export function createMarkDecorator(deps: IDecoratorDeps): Decorator {
  return (_host, state) => state.marks.forEach(mark => decorate(mark, deps));
}
