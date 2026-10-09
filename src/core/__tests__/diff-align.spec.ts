import fc from 'fast-check';
import { alignRendered, mapRenderedRange, RenderedChar } from '../align';
import { analyze } from '../analyze';
import { applyEdits, diffText, matchSequences } from '../diff';
import { markdownDocument } from './arbitraries';

describe('diff', () => {
  it('produces edits that rebuild the target', () => {
    fc.assert(
      fc.property(
        fc.string(),
        fc.string(),
        (a, b) => applyEdits(a, diffText(a, b)) === b
      ),
      { numRuns: 2000 }
    );
  });

  it('keeps edits small for marker insertions', () => {
    expect(diffText('one two three', 'one ==two== three')).toEqual([
      { start: 4, end: 4, text: '==' },
      { start: 7, end: 7, text: '==' }
    ]);
  });

  it('never splits a surrogate pair', () => {
    const edits = diffText('a😀b', 'a😃b');
    expect(edits).toEqual([{ start: 1, end: 3, text: '😃' }]);
  });

  it('gives up beyond the distance budget', () => {
    expect(matchSequences([...'abc'], [...'xyz'], 2)).toBeNull();
  });
});

function renderedCharsOf(source: string): RenderedChar[] {
  return analyze(source).visible.map(t => (t.kind === 'char' ? t.char : null));
}

describe('alignment', () => {
  it('maps a rendered selection to source, including repeated phrases', () => {
    const source = 'the **cat** and the cat\n';
    const analysis = analyze(source);
    const rendered = renderedCharsOf(source);
    const map = alignRendered(rendered, analysis.visible);
    expect(map).not.toBeNull();
    const second = rendered.join('').lastIndexOf('the cat');
    const range = mapRenderedRange(
      rendered,
      map ?? new Int32Array(),
      analysis.visible,
      second,
      second + 6
    );
    expect(range).toEqual({ start: 16, end: 23 });
  });

  it('tolerates extra rendered characters such as heading anchors', () => {
    const source = '## Title\n\nbody\n';
    const analysis = analyze(source);
    const rendered: RenderedChar[] = [...'Title¶body'];
    const map = alignRendered(rendered, analysis.visible) ?? new Int32Array();
    expect(mapRenderedRange(rendered, map, analysis.visible, 0, 4)).toEqual({
      start: 3,
      end: 8
    });
    expect(mapRenderedRange(rendered, map, analysis.visible, 5, 5)).toBe(
      'unmatched'
    );
  });

  it('reports blank selections', () => {
    const analysis = analyze('a b');
    const rendered: RenderedChar[] = [...'a b'];
    const map = alignRendered(rendered, analysis.visible) ?? new Int32Array();
    expect(mapRenderedRange(rendered, map, analysis.visible, 1, 1)).toBe(
      'blank'
    );
  });

  it('is the identity for the analysis own text', () => {
    fc.assert(
      fc.property(markdownDocument, source => {
        const analysis = analyze(source);
        const rendered = renderedCharsOf(source);
        const map = alignRendered(rendered, analysis.visible);
        return (
          map !== null &&
          rendered.every((c, i) => c === null || /\s/.test(c) || map[i] === i)
        );
      }),
      { numRuns: 300 }
    );
  });
});
