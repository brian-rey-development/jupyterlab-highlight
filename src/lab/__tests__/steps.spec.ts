import { describe, expect, it } from 'vitest';
import { analyze } from '../../core';
import type { ISegment } from '../segments';
import { hasNoteLink, isCurrent, isStale } from '../steps';
import { fakeSource } from './fakes';

describe('isStale', () => {
  it('is false while the text is the one that was captured', () => {
    expect(isStale(fakeSource('hello'), 'hello')).toBe(false);
  });

  it('is true once the text changed or the source is gone', () => {
    const source = fakeSource('hello');
    expect(isStale(source, 'other')).toBe(true);
    source.alive = false;
    expect(isStale(source, 'hello')).toBe(true);
  });
});

describe('isCurrent', () => {
  it('follows the stale check of the segment source and text', () => {
    const source = fakeSource('hello');
    const segment: ISegment = {
      source,
      text: 'hello',
      offset: 0,
      analysis: analyze('hello'),
      range: null,
      touched: []
    };
    expect(isCurrent(segment)).toBe(true);
    source.value = 'changed';
    expect(isCurrent(segment)).toBe(false);
  });
});

describe('hasNoteLink', () => {
  const analysis = analyze(
    '==a==[^hl-1] ==b== ==c==[^gone]\n\n[^hl-1]: note\n'
  );

  it('is true for a highlight that references a note', () => {
    expect(hasNoteLink(analysis, 0)).toBe(true);
  });

  it('counts a reference without definition as a note link', () => {
    expect(hasNoteLink(analysis, 2)).toBe(true);
  });

  it('is false without a reference or for an unknown highlight', () => {
    expect(hasNoteLink(analysis, 1)).toBe(false);
    expect(hasNoteLink(analysis, 9)).toBe(false);
  });
});
