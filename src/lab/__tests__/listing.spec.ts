// @vitest-environment jsdom
import './polyfill';
// @vitest-environment jsdom
import './polyfill';
import { describe, expect, it } from 'vitest';
import { analyze } from '../../core';
import { listHighlights, noteOf } from '../listing';
import { fakeAdapter, fakeSource } from './fakes';

describe('listHighlights', () => {
  it('lists highlights in order with resolved colors', () => {
    const adapter = fakeAdapter([fakeSource('==one== and ==green:two==')]);
    const [first, second] = listHighlights(adapter, 'yellow');
    expect(first).toMatchObject({ index: 0, text: 'one', color: 'yellow' });
    expect(second).toMatchObject({ index: 1, text: 'two', color: 'green' });
  });

  it('uses the given default color for plain markers', () => {
    const adapter = fakeAdapter([fakeSource('==one==')]);
    expect(listHighlights(adapter, 'pink')[0].color).toBe('pink');
  });

  it('keeps inline formatting in the markdown field only', () => {
    const adapter = fakeAdapter([fakeSource('==a **b** c==')]);
    const [info] = listHighlights(adapter);
    expect(info.markdown).toBe('a **b** c');
    expect(info.text).toBe('a b c');
  });

  it('reads notes and flags references without a definition', () => {
    const source = '==noted==[^hl-1] ==lost==[^hl-2]\n\n[^hl-1]: the note\n';
    const [noted, lost] = listHighlights(fakeAdapter([fakeSource(source)]));
    expect(noted).toMatchObject({ note: 'the note', noteMissing: false });
    expect(lost).toMatchObject({ note: null, noteMissing: true });
  });

  it('covers every source of a notebook with its cell index', () => {
    const adapter = fakeAdapter(
      [
        fakeSource('==a==', 1, true),
        fakeSource('plain', 3, true),
        fakeSource('==b==', 4, true)
      ],
      { path: 'nb.ipynb', isNotebook: true }
    );
    const infos = listHighlights(adapter);
    expect(infos.map(i => [i.sourceIndex, i.index, i.path])).toEqual([
      [1, 0, 'nb.ipynb'],
      [4, 0, 'nb.ipynb']
    ]);
  });

  it('returns nothing for a document without sources', () => {
    expect(listHighlights(fakeAdapter([]))).toEqual([]);
  });
});

describe('noteOf', () => {
  const analysis = analyze(
    '==a==[^hl-1] ==b== ==c==[^hl-2]\n\n[^hl-1]: first\n'
  );

  it('returns the markdown of the linked definition', () => {
    expect(noteOf(analysis, 0)).toBe('first');
  });

  it('is empty without a note, with a missing definition or a bad index', () => {
    expect(noteOf(analysis, 1)).toBe('');
    expect(noteOf(analysis, 2)).toBe('');
    expect(noteOf(analysis, 9)).toBe('');
  });
});
