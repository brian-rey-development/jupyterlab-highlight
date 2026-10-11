import { nullTranslator } from '@jupyterlab/translation';
import { describe, expect, it } from 'vitest';
import { EMPTY_DATA, IPanelData } from '../panel-data';
import { skippedText, statusText } from '../panel-status';
import { fakeAdapter } from './fakes';

const trans = nullTranslator.load('test');

function dataWith(skipped: number[], isNotebook: boolean): IPanelData {
  return { ...EMPTY_DATA, adapter: fakeAdapter([], { isNotebook }), skipped };
}

describe('skippedText', () => {
  it('names the cells that are too large, counting from one', () => {
    expect(skippedText(trans, dataWith([2, 6], true))).toBe(
      'These cells are too large to analyze and are not listed (Cell 3, Cell 7).'
    );
  });

  it('uses the singular for a single cell', () => {
    expect(skippedText(trans, dataWith([4], true))).toBe(
      'This cell is too large to analyze and is not listed (Cell 5).'
    );
  });

  it('caps the list and counts the rest', () => {
    const many = Array.from({ length: 11 }, (_, i) => i);
    expect(skippedText(trans, dataWith(many, true))).toContain(
      'Cell 8, 3 more'
    );
  });

  it('stays generic for a file', () => {
    expect(skippedText(trans, dataWith([0], false))).toBe(
      'Some content is too large to analyze and is not listed.'
    );
  });
});

describe('statusText', () => {
  it('asks for a document, then for a first highlight', () => {
    expect(statusText(trans, EMPTY_DATA)).toContain('Open a markdown file');
    expect(statusText(trans, dataWith([], false))).toContain(
      'No highlights yet'
    );
  });
});
