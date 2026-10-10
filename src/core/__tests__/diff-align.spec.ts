import fc from 'fast-check';
import { alignRendered, mapRenderedRange, RenderedChar } from '../align';
import { analyze } from '../analyze';
import { applyEdits, diffText } from '../diff';
import { matchSequences } from '../myers';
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

  it('produces sorted, disjoint edits that never create lone surrogates', () => {
    const unit = fc.constantFrom('a', 'b', '👍', '😀', '✅', ' ', '\n');
    const text = fc.array(unit, { maxLength: 24 }).map(parts => parts.join(''));
    const lone =
      /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
    fc.assert(
      fc.property(text, text, (a, b) => {
        const edits = diffText(a, b);
        const ordered = edits.every(
          (e, i) => i === 0 || edits[i - 1].end < e.start
        );
        const bounded = edits.every(e => !lone.test(a.slice(e.start, e.end)));
        const result = applyEdits(a, edits);
        const reversed = applyEdits(a, [...edits].reverse());
        return (
          ordered &&
          bounded &&
          result === b &&
          reversed === b &&
          !lone.test(result)
        );
      }),
      { numRuns: 3000 }
    );
  });

  it('keeps emoji replacements whole', () => {
    expect(applyEdits('👍', diffText('👍', 'x😀'))).toBe('x😀');
    const before = 'see ==a b==[^hl-1] now\n\n[^hl-1]: 👍\n';
    const after = 'see ==a b==[^hl-1] now\n\n[^hl-1]: ✅ 😀\n';
    expect(applyEdits(before, diffText(before, after))).toBe(after);
  });

  it('diffs a huge unrelated note quickly with a single replacement', () => {
    const before = `x\n\n[^a]: ${'ab'.repeat(20_000)}\n`;
    const after = `x\n\n[^a]: ${'cd'.repeat(20_000)}\n`;
    const start = performance.now();
    const edits = diffText(before, after);
    expect(performance.now() - start).toBeLessThan(2000);
    expect(applyEdits(before, edits)).toBe(after);
    expect(edits).toHaveLength(1);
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
