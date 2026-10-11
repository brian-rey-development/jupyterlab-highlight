import fc from 'fast-check';
import type { Nodes, Root } from 'mdast';
import { alignRendered, mapRenderedRange, RenderedChar } from '../align';
import { analyze } from '../analyze';
import { highlightMarkdown } from '../excerpt';
import { delimiterRunSignature } from '../flanking';
import { findMathRanges } from '../math';
import { planHighlightWithNote } from '../plan/compound';
import { planHighlight } from '../plan/highlight';
import { planSetNote } from '../plan/note';
import { planRecolor } from '../plan/recolor';
import { planDeleteDefinition, planRemoveAt } from '../plan/remove';
import { collectScopes } from '../scopes';
import { renderSource } from '../transform';
import { proseDocument } from './arbitraries';
import {
  expectOk,
  markTexts,
  OPTIONS,
  renderHighlighted,
  RENDERERS,
  select,
  visibleString
} from './helpers';

const TIME_LIMIT_MS = 2000;

function at(offset: number) {
  const point = (o: number) => ({ line: 1, column: o + 1, offset: o });
  return { start: point(offset), end: point(offset + 1) };
}

function charsOf(source: string): RenderedChar[] {
  return analyze(source).visible.map(t =>
    t.kind === 'opaque' ? null : t.char
  );
}

describe('planning large documents', () => {
  const paragraphs = (count: number) =>
    Array.from(
      { length: count },
      (_, i) => `Paragraph ${i} has **some** words, ==marked== here.`
    ).join('\n\n') + '\n';

  it.each([200, 500])('highlights %i paragraphs in one pass', count => {
    const source = paragraphs(count);
    const analysis = analyze(source);
    const start = performance.now();
    const result = planHighlight(
      analysis,
      { start: 0, end: source.length },
      'pink',
      OPTIONS
    );
    expect(performance.now() - start).toBeLessThan(TIME_LIMIT_MS);
    const after = analyze(expectOk(result));
    expect(after.highlights).toHaveLength(count);
    expect(after.highlights.every(h => h.color === 'pink')).toBe(true);
  });

  it('matches highlighting each block on its own, last to first', () => {
    fc.assert(
      fc.property(
        proseDocument,
        fc.constantFrom('pink', 'green'),
        (source, color) => {
          const whole = planHighlight(
            analyze(source),
            { start: 0, end: source.length },
            color,
            OPTIONS
          );
          const ranges = analyze(source).containers.map(c => c.range);
          let current = source;
          for (const range of [...ranges].reverse()) {
            const step = planHighlight(analyze(current), range, color, OPTIONS);
            if (step.ok) {
              current = step.source;
            } else if (
              !['outside-text', 'empty-selection'].includes(step.reason)
            ) {
              return !whole.ok;
            }
          }
          return whole.ok ? whole.source === current : current === source;
        }
      ),
      { numRuns: 300 }
    );
  });

  it('answers with a failure instead of overflowing the stack', () => {
    const source = '>'.repeat(800) + ' hello world';
    const analysis = analyze(source);
    const range = { start: source.length - 11, end: source.length };
    const result = planHighlight(analysis, range, 'yellow', OPTIONS);
    expect(result).toEqual({ ok: false, reason: 'too-large' });
  });

  it('collects scopes of a very deep tree without recursion', () => {
    const depth = 50_000;
    let node: Nodes = {
      type: 'paragraph',
      children: [],
      position: at(depth)
    };
    for (let level = depth - 1; level >= 0; level -= 1) {
      node = { type: 'blockquote', children: [node], position: at(level) };
    }
    const root: Root = { type: 'root', children: [node] };
    expect(collectScopes(root)).toEqual([{ start: depth, end: depth + 1 }]);
  });

  it('computes emphasis signatures for very deep trees', () => {
    const source = '>'.repeat(800) + ' a *b* c';
    const signature = delimiterRunSignature(analyze(source));
    expect(signature.split('|')[0]).toBe('*1 *1');
  });
});

describe('raw HTML', () => {
  const source = '<div>foo</div>\n\nfoo bar\n';

  it('keeps the text of an HTML block out of the next paragraph', () => {
    const analysis = analyze(source);
    const rendered = [...'foofoo bar'];
    const map = alignRendered(rendered, analysis.visible) ?? new Int32Array();
    const html = mapRenderedRange(rendered, map, analysis.visible, 0, 2);
    const body = mapRenderedRange(rendered, map, analysis.visible, 3, 5);
    expect(html).toBe('unmatched');
    expect(body).toEqual({ start: 16, end: 19 });
  });

  it('shows tag free text and hides comments and scripts', () => {
    const html = '<p>a &amp; <b>b</b><!-- no --><script>x()</script></p>\n';
    const text = analyze(html)
      .visible.map(t => (t.kind === 'foreign' ? t.char : '?'))
      .join('');
    expect(text).toBe('a & b');
  });

  it('refuses to highlight text inside an HTML block', () => {
    const analysis = analyze(source);
    const result = planHighlight(
      analysis,
      { start: 5, end: 8 },
      'yellow',
      OPTIONS
    );
    expect(result).toEqual({ ok: false, reason: 'in-html' });
  });

  it('keeps large HTML tables alignable', () => {
    const rows = Array.from(
      { length: 300 },
      (_, i) => `<tr><td>cell ${i} with some text</td></tr>`
    ).join('');
    const table = `<table>${rows}</table>\n\nfoo\n`;
    const analysis = analyze(table);
    const rendered = charsOf(table);
    const map = alignRendered(rendered, analysis.visible);
    expect(map).not.toBeNull();
    const at = rendered.length - 3;
    const range = mapRenderedRange(
      rendered,
      map ?? new Int32Array(),
      analysis.visible,
      at,
      at + 2
    );
    expect(range).toEqual({ start: table.length - 4, end: table.length - 1 });
  });
});

describe('code is literal', () => {
  it.each([
    ['entity', 'see `a&amp;b` here', 'a&amp;b'],
    ['backslashes', 'see `a\\\\b` here', 'a\\\\b'],
    ['block', '```\na&lt;\\\\n\n```\n', 'a&lt;\\\\n']
  ])('maps %s text one to one', (_, source, code) => {
    const text = visibleString(analyze(source));
    expect(text).toContain(code);
  });

  it('highlights text around a code span with escapes', () => {
    const source = '==regex `\\d+` here==\n';
    const analysis = analyze(source);
    expect(analysis.highlights[0].text).toBe('regex \\d+ here');
    for (const [, render] of RENDERERS) {
      const html = renderHighlighted(source, render);
      expect(markTexts(html)).toEqual([analysis.highlights[0].text]);
    }
  });
});

describe('links written as URLs', () => {
  const sources = [
    'see http://a.com/?x=YWJj==&y=ZGVm== now\n',
    'see <http://a.com/?x=a==&y=b==> now\n'
  ];

  it.each(sources)('are not scanned for markers: %s', source => {
    expect(analyze(source).highlights).toEqual([]);
    for (const [, render] of RENDERERS) {
      expect(renderHighlighted(source, render)).toBe(render(source));
    }
  });

  it('still scans links with bracket text', () => {
    const analysis = analyze('see [==a b==](http://x.com) now\n');
    expect(analysis.highlights.map(h => h.text)).toEqual(['a b']);
  });
});

describe('math stays untouched by edits', () => {
  it('refuses the marker position that would turn dollars into math', () => {
    const source = '$x$`code`\n';
    const result = planHighlight(
      analyze(source),
      select(source, 'code'),
      'yellow',
      OPTIONS
    );
    const planned = result.ok ? result.source : source;
    expect(planned).not.toBe('$x$==`code`==\n');
    expect(findMathRanges(planned)).toEqual(findMathRanges(source));
  });

  it('never changes the math found in the document', () => {
    const piece = fc.constantFrom('$', '`', 'a', ' b', 'c d', '\n', '$$');
    fc.assert(
      fc.property(
        fc.array(piece, { minLength: 1, maxLength: 14 }),
        fc.nat(),
        fc.nat(),
        (parts, a, b) => {
          const source = parts.join('');
          const analysis = analyze(source);
          if (analysis.visible.length === 0) {
            return true;
          }
          const [x, y] = [a, b].map(n => n % analysis.visible.length).sort();
          const range = {
            start: analysis.visible[x].start,
            end: analysis.visible[y].end
          };
          const result = planHighlight(analysis, range, 'yellow', OPTIONS);
          return (
            !result.ok ||
            findMathRanges(result.source).length === analysis.math.length
          );
        }
      ),
      { numRuns: 3000 }
    );
  });

  it('still allows math inside notes', () => {
    const source = 'a ==b== c\n';
    const noted = planSetNote(analyze(source), 0, 'costs $x$ and $y$', OPTIONS);
    expect(expectOk(noted)).toContain('[^hl-1]: costs $x$ and $y$');
  });
});

describe('notes next to existing highlights', () => {
  it('saves the note when the selection is exactly a same color highlight', () => {
    const source = '==a b== c\n';
    const result = planHighlightWithNote(
      analyze(source),
      select(source, 'a b'),
      'yellow',
      'x',
      OPTIONS
    );
    expect(expectOk(result)).toBe('==a b==[^hl-1] c\n\n[^hl-1]: x\n');
  });

  it('stays unchanged when there is no note to save', () => {
    const source = '==a b== c\n';
    const result = planHighlightWithNote(
      analyze(source),
      select(source, 'a b'),
      'yellow',
      '  ',
      OPTIONS
    );
    expect(result).toEqual({ ok: false, reason: 'unchanged' });
  });

  it('removes a note whose definition is written twice', () => {
    const source = 'see ==a==[^hl-1] now\n\n[^hl-1]: one\n\n[^hl-1]: two\n';
    expect(expectOk(planRemoveAt(analyze(source), 0))).toBe('see a now\n');
  });

  it('deletes every copy of an orphaned definition', () => {
    const source = 'text\n\n[^hl-9]: one\n\n[^hl-9]: two\n';
    expect(expectOk(planDeleteDefinition(analyze(source), 'hl-9'))).toBe(
      'text\n'
    );
  });

  it('renders a duplicated note definition like the first one', () => {
    const source = 'see ==a==[^hl-1] now\n\n[^hl-1]: one\n\n[^hl-1]: two\n';
    expect(renderSource(analyze(source))).not.toContain('two');
  });

  it('skips labels that are only written as text', () => {
    const source = 'see[^hl-1] and ==a==\n';
    const noted = expectOk(planSetNote(analyze(source), 0, 'n', OPTIONS));
    expect(noted).toBe('see[^hl-1] and ==a==[^hl-2]\n\n[^hl-2]: n\n');
  });
});

describe('recolor', () => {
  it.each(['==yellow:x==\n', '==x==\n'])(
    'reports unchanged for the color it already has: %j',
    source => {
      expect(planRecolor(analyze(source), 0, 'yellow', OPTIONS)).toEqual({
        ok: false,
        reason: 'unchanged'
      });
    }
  );

  it('reports the color as written in the markup', () => {
    const pink = planRecolor(analyze('==x==\n'), 0, 'pink', OPTIONS);
    const plain = planRecolor(analyze('==pink:x==\n'), 0, 'yellow', OPTIONS);
    expect(pink.ok && pink.changes[0].color).toBe('pink');
    expect(plain.ok && plain.changes[0].color).toBeNull();
  });
});

describe('highlightMarkdown', () => {
  it.each([
    ['block quote', '> ==foo\n> bar==\n', 'foo\nbar'],
    ['list item', '- ==foo\n  *bar*\n  baz==\n', 'foo\n*bar*\nbaz'],
    ['nested', '> - ==foo\n>   bar==\n', 'foo\nbar'],
    ['plain', '==foo\nbar==\n', 'foo\nbar'],
    ['one line', '> a ==foo== b\n', 'foo']
  ])('strips container prefixes in a %s', (_, source, expected) => {
    expect(highlightMarkdown(analyze(source), 0)).toBe(expected);
  });

  it('is empty for an unknown highlight', () => {
    expect(highlightMarkdown(analyze('plain'), 3)).toBe('');
  });
});
