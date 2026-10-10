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

function applyDescending(model: ITextModel, edits: readonly IEdit[]): void {
  [...edits]
    .sort((a, b) => b.start - a.start)
    .forEach(edit => model.updateSource(edit.start, edit.end, edit.text));
}

export function textSource(parts: ISourceParts): IMarkdownSource {
  const { model, ...rest } = parts;
  return {
    ...rest,
    text: () => model.getSource(),
    apply: edits => model.transact(() => applyDescending(model, edits))
  };
}
