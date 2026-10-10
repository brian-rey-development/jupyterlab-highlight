// @vitest-environment jsdom
import './polyfill';
import { describe, expect, it } from 'vitest';
import { analyze, MAX_ANALYZE_LENGTH } from '../../core';
import { RenderedHosts } from '../hosts';
import { listHighlights, noteOf, skippedSources } from '../listing';
import { fakeAdapter, fakeSource } from './fakes';

const hosts = new RenderedHosts(() => undefined);
const DEFAULT = 'yellow';

describe('listHighlights', () => {
  it('lists highlights in order with resolved colors', () => {
    const adapter = fakeAdapter([fakeSource('==one== and ==green:two==')]);
    const [first, second] = listHighlights(adapter, 'yellow', hosts);
    expect(first).toMatchObject({ index: 0, text: 'one', color: 'yellow' });
    expect(second).toMatchObject({ index: 1, text: 'two', color: 'green' });
  });

  it('uses the given default color for plain markers', () => {
    const adapter = fakeAdapter([fakeSource('==one==')]);
    expect(listHighlights(adapter, 'pink', hosts)[0].color).toBe('pink');
  });

  it('keeps inline formatting in the markdown field only', () => {
    const adapter = fakeAdapter([fakeSource('==a **b** c==')]);
    const [info] = listHighlights(adapter, DEFAULT, hosts);
    expect(info.markdown).toBe('a **b** c');
    expect(info.text).toBe('a b c');
  });

  it('reads notes and flags references without a definition', () => {
    const source = '==noted==[^hl-1] ==lost==[^hl-2]\n\n[^hl-1]: the note\n';
    const [noted, lost] = listHighlights(
      fakeAdapter([fakeSource(source)]),
      DEFAULT,
      hosts
    );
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
    const infos = listHighlights(adapter, DEFAULT, hosts);
    expect(infos.map(i => [i.sourceIndex, i.index, i.path])).toEqual([
      [1, 0, 'nb.ipynb'],
      [4, 0, 'nb.ipynb']
    ]);
  });

  it('returns nothing for a document without sources', () => {
    expect(listHighlights(fakeAdapter([]), DEFAULT, hosts)).toEqual([]);
  });
});

describe('listHighlights front matter', () => {
  it('lists nothing from a source without highlight syntax', () => {
    expect(
      listHighlights(fakeAdapter([fakeSource('plain')]), DEFAULT, hosts)
    ).toEqual([]);
  });

  it('hides the front matter only when the viewer hid it', () => {
    const text = '---\nnote: ==y==\n---\n==x==';
    const plain = fakeSource(text);
    expect(listHighlights(fakeAdapter([plain]), DEFAULT, hosts)).toHaveLength(
      1
    );
    const element = document.createElement('div');
    element.className = 'jp-RenderedMarkdown';
    element.innerHTML =
      '<mark class="jp-hl">y</mark> <mark class="jp-hl">x</mark>';
    const rendered = new RenderedHosts(() => undefined);
    rendered.record(element, text, null);
    const shown = { ...fakeSource(text), host: () => element };
    const infos = listHighlights(fakeAdapter([shown]), DEFAULT, rendered);
    expect(infos.map(info => info.text)).toEqual(['y', 'x']);
  });
});

describe('skippedSources', () => {
  const huge = `==x== ${'a'.repeat(MAX_ANALYZE_LENGTH)}`;

  it('counts the sources too large to analyze', () => {
    const adapter = fakeAdapter([
      fakeSource(huge, 0, true),
      fakeSource('==a==', 1, true)
    ]);
    expect(skippedSources(adapter, hosts)).toBe(1);
    expect(listHighlights(adapter, DEFAULT, hosts)).toHaveLength(1);
  });

  it('ignores large sources without any highlight syntax', () => {
    const plain = fakeSource('a'.repeat(MAX_ANALYZE_LENGTH + 1));
    expect(skippedSources(fakeAdapter([plain]), hosts)).toBe(0);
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
