import type { IEdit } from '../core';
import type { IMarkdownSource } from './sources';

export interface ITextModel {
  getSource(): string;
  updateSource(start: number, end: number, value?: string): void;
  transact(fn: () => void): void;
}

export interface ISourceParts {
  readonly index: number;
  readonly isCell: boolean;
  readonly model: ITextModel;
  isAlive(): boolean;
  isEditable(): boolean;
  host(): HTMLElement | null;
  refresh(): void;
}

export function isTextModel(value: unknown): value is ITextModel {
  return (
    typeof value === 'object' &&
    value !== null &&
    'getSource' in value &&
    typeof value.getSource === 'function' &&
    'updateSource' in value &&
    typeof value.updateSource === 'function' &&
    'transact' in value &&
    typeof value.transact === 'function'
  );
}

/**
 * Edits do not overlap and come in ascending order, so applying them from
 * the end keeps earlier offsets valid. An insertion shares its start with
 * the edit that follows it, so of equal starts the later one goes first.
 */
function applyDescending(model: ITextModel, edits: readonly IEdit[]): void {
  edits
    .map((edit, order) => ({ edit, order }))
    .sort((a, b) => b.edit.start - a.edit.start || b.order - a.order)
    .forEach(({ edit }) => model.updateSource(edit.start, edit.end, edit.text));
}

export function textSource(parts: ISourceParts): IMarkdownSource {
  const { model, ...rest } = parts;
  return {
    ...rest,
    text: () => model.getSource(),
    apply: edits => model.transact(() => applyDescending(model, edits))
  };
}
