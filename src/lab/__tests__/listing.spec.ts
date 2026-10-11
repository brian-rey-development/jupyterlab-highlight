import { afterAll, describe, expect, it, vi } from 'vitest';
import { analyze, MAX_ANALYZE_LENGTH } from '../../core';
import { AnalysisCache } from '../analysis';
import { RenderedHosts } from '../hosts';
import { nullTranslator } from '@jupyterlab/translation';
import {
  hasAnyHighlight,
  listHighlights,
  noteOf,
  skippedNames,
  skippedSources
} from '../listing';
import { fakeAdapter, fakeSource } from './fakes';

const hosts = new RenderedHosts(() => undefined);
const DEFAULT = 'yellow';

describe('listHighlights', () => {
  it('drops blockquote prefixes from a highlight that spans lines', () => {
    const adapter = fakeAdapter([fakeSource('> ==first\n> second==')]);
    const [info] = listHighlights(adapter, DEFAULT, hosts);
    expect(info.markdown).toBe('first\nsecond');
  });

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
    expect(skippedSources(adapter, hosts)).toEqual([{ index: 0 }]);
    expect(listHighlights(adapter, DEFAULT, hosts)).toHaveLength(1);
  });

  it('ignores large sources without any highlight syntax', () => {
    const plain = fakeSource('a'.repeat(MAX_ANALYZE_LENGTH + 1));
    expect(skippedSources(fakeAdapter([plain]), hosts)).toEqual([]);
  });
});

describe('skippedNames', () => {
  const trans = nullTranslator.load('jupyterlab_highlight');

  it('names the cells of a notebook', () => {
    const skipped = [{ index: 2 }, { index: 6 }];
    expect(skippedNames(trans, true, skipped)).toBe('Cell 3, Cell 7');
  });

  it('names the document for a file', () => {
    expect(skippedNames(trans, false, [{ index: 0 }])).toBe('the document');
  });
});

describe('hasAnyHighlight', () => {
  it('finds a highlight in a later source and stops there', () => {
    const adapter = fakeAdapter([
      fakeSource('plain', 0, true),
      fakeSource('==a==', 1, true)
    ]);
    expect(hasAnyHighlight(adapter, hosts)).toBe(true);
  });

  it('is false for syntax without highlights or an empty document', () => {
    const adapter = fakeAdapter([fakeSource('**bold**', 0, true)]);
    expect(hasAnyHighlight(adapter, hosts)).toBe(false);
    expect(hasAnyHighlight(fakeAdapter([]), hosts)).toBe(false);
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

describe('hostile cells', () => {
  class Hostile extends AnalysisCache {
    override get(text: string) {
      if (text.includes('HOSTILE')) {
        throw new TypeError('analysis crashed');
      }
      return super.get(text);
    }
  }

  const crashing = new RenderedHosts(() => undefined, new Hostile());
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  afterAll(() => quiet.mockRestore());

  function notebook() {
    const gone = fakeSource('==gone==', 1, true);
    gone.text = () => {
      throw new Error('cell disposed');
    };
    return fakeAdapter(
      [
        fakeSource('==fine== one', 0, true),
        fakeSource('HOSTILE ==bad==', 2, true),
        gone,
        fakeSource('==fine== two', 3, true)
      ],
      { isNotebook: true }
    );
  }

  it('lists the other cells', () => {
    const infos = listHighlights(notebook(), DEFAULT, crashing);
    expect(infos.map(info => info.text)).toEqual(['fine', 'fine']);
  });

  it('still sees a highlight elsewhere', () => {
    expect(hasAnyHighlight(notebook(), crashing)).toBe(true);
    const hostileOnly = fakeAdapter([fakeSource('HOSTILE ==bad==', 0, true)]);
    expect(hasAnyHighlight(hostileOnly, crashing)).toBe(false);
  });

  it('reports unreadable cells as skipped instead of throwing', () => {
    expect(skippedSources(notebook(), crashing)).toEqual([
      { index: 2 },
      { index: 1 }
    ]);
  });
});

describe('adapter that cannot list its sources', () => {
  it('yields nothing instead of throwing', () => {
    const adapter = fakeAdapter([]);
    adapter.sources = () => {
      throw new Error('disposed');
    };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(listHighlights(adapter, DEFAULT, hosts)).toEqual([]);
    expect(hasAnyHighlight(adapter, hosts)).toBe(false);
    expect(skippedSources(adapter, hosts)).toEqual([]);
    quiet.mockRestore();
  });
});
