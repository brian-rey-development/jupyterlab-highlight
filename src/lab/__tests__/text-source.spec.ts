import { describe, expect, it, vi } from 'vitest';
import type { IEdit } from '../../core';
import { isTextModel, ITextModel, textSource } from '../text-source';

function model(initial: string) {
  const state = { value: initial, transactions: 0 };
  const text: ITextModel = {
    getSource: () => state.value,
    updateSource: (start, end, value = '') => {
      state.value =
        state.value.slice(0, start) + value + state.value.slice(end);
    },
    transact: fn => {
      state.transactions += 1;
      fn();
    }
  };
  return { state, text };
}

function sourceOf(initial: string) {
  const { state, text } = model(initial);
  const source = textSource({
    index: 0,
    isCell: false,
    model: text,
    isAlive: () => true,
    isEditable: () => true,
    host: () => null,
    refresh: vi.fn()
  });
  return { state, source };
}

describe('textSource', () => {
  it('reads the text of the model', () => {
    expect(sourceOf('hello').source.text()).toBe('hello');
  });

  it('applies edits from the end so earlier offsets stay valid', () => {
    const { state, source } = sourceOf('abcdef');
    source.apply([
      { start: 0, end: 1, text: 'X' },
      { start: 4, end: 5, text: 'YY' }
    ]);
    expect(state.value).toBe('XbcdYYf');
  });

  it('applies edits given out of order', () => {
    const { state, source } = sourceOf('abcdef');
    source.apply([
      { start: 4, end: 5, text: 'Y' },
      { start: 0, end: 1, text: 'X' }
    ]);
    expect(state.value).toBe('XbcdYf');
  });

  it('applies the later of two edits with the same start first', () => {
    const edits: IEdit[] = [
      { start: 2, end: 2, text: 'X' },
      { start: 2, end: 4, text: 'Y' }
    ];
    const { state, source } = sourceOf('abcdef');
    source.apply(edits);
    expect(state.value).toBe('abXYef');
  });

  it('runs all edits in one transaction and leaves the input untouched', () => {
    const edits: IEdit[] = [
      { start: 3, end: 3, text: 'a' },
      { start: 0, end: 0, text: 'b' }
    ];
    const { state, source } = sourceOf('xyz');
    source.apply(edits);
    expect(state.transactions).toBe(1);
    expect(edits[0].start).toBe(3);
  });

  it('exposes the parts it was given', () => {
    const { source } = sourceOf('x');
    expect(source).toMatchObject({ index: 0, isCell: false });
    expect(source.isAlive()).toBe(true);
    expect(source.host()).toBeNull();
  });
});

describe('isTextModel', () => {
  it('accepts the three methods and nothing less', () => {
    expect(isTextModel(model('x').text)).toBe(true);
    expect(isTextModel({ getSource: () => '', updateSource: () => 0 })).toBe(
      false
    );
    expect(isTextModel(null)).toBe(false);
    expect(isTextModel('text')).toBe(false);
  });
});
