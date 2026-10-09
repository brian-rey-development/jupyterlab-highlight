/**
 * Acceptance cases reported against the prototype. Highlighting text that
 * involves bold or other inline formatting must produce balanced markdown,
 * render across formatting boundaries with the real parser, round trip
 * byte for byte and keep formatting intact when recolored.
 */
import { analyze } from '../analyze';
import { planHighlight } from '../plan/highlight';
import { planRecolor } from '../plan/recolor';
import { planRemove } from '../plan/remove';
import { structureSignature } from '../signature';
import {
  expectOk,
  markTexts,
  OPTIONS,
  renderHighlighted,
  RENDERERS,
  select,
  stripMarks
} from './helpers';

const STATELESS =
  '1. **It is stateless.** Each call is independent. The model carries nothing from one request to the next.\n2. **It is bounded.** The context window is finite.\n';
const CONTEXT =
  "Because the model's knowledge is frozen and its input bounded, you need **context**, a deliberate process for putting the right information in front of it.\n";
const BOOK =
  "Chip Huyen's book *AI Engineering* (2025) gave it a fuller treatment.\n";

interface ICase {
  readonly name: string;
  readonly source: string;
  readonly select: string;
  readonly occurrence?: number;
  /** Exact expected markdown, when the placement matters to the reader. */
  readonly expected?: string;
  /** Number of highlights created (one per block). */
  readonly count?: number;
}

const CASES: readonly ICase[] = [
  {
    name: 'only the bold text',
    source: STATELESS,
    select: 'It is stateless.',
    expected: STATELESS.replace(
      '**It is stateless.**',
      '**==It is stateless.==**'
    )
  },
  {
    name: 'part of the bold text',
    source: STATELESS,
    select: 'stateless',
    expected: STATELESS.replace('It is stateless.', 'It is ==stateless==.')
  },
  {
    name: 'starts inside bold and continues into plain text',
    source: STATELESS,
    select: 'It is stateless. Each call is independent.',
    expected: STATELESS.replace(
      '**It is stateless.** Each call is independent.',
      '==**It is stateless.** Each call is independent.=='
    )
  },
  {
    name: 'starts in the middle of the bold text',
    source: STATELESS,
    select: 'stateless. Each call',
    expected: STATELESS.replace(
      '**It is stateless.** Each call',
      '==**It is stateless.** Each call=='
    )
  },
  {
    name: 'ends inside bold',
    source: CONTEXT,
    select: 'you need cont',
    expected: CONTEXT.replace(
      'you need **context**',
      '==you need **context**=='
    )
  },
  {
    name: 'starts inside bold and ends after the comma',
    source: CONTEXT,
    select: 'context, a deliberate process',
    expected: CONTEXT.replace(
      '**context**, a deliberate process',
      '==**context**, a deliberate process=='
    )
  },
  {
    name: 'italic title only',
    source: BOOK,
    select: 'AI Engineering',
    expected: BOOK.replace('*AI Engineering*', '*==AI Engineering==*')
  },
  {
    name: 'into italic',
    source: BOOK,
    select: 'book AI Eng',
    expected: BOOK.replace('book *AI Engineering*', '==book *AI Engineering*==')
  },
  {
    name: 'out of italic',
    source: BOOK,
    select: 'Engineering (2025)',
    expected: BOOK.replace(
      '*AI Engineering* (2025)',
      '==*AI Engineering* (2025)=='
    )
  },
  { name: 'possessive apostrophe', source: BOOK, select: "Chip Huyen's book" },
  {
    name: 'inline code is kept whole',
    source: 'Call `fetch()` to load it.\n',
    select: 'etch',
    expected: 'Call ==`fetch()`== to load it.\n'
  },
  {
    name: 'across inline code',
    source: 'Call `fetch()` to load it.\n',
    select: 'fetch() to',
    expected: 'Call ==`fetch()` to== load it.\n'
  },
  {
    name: 'inside a link',
    source: 'See [the docs](https://example.org) here.\n',
    select: 'docs',
    expected: 'See [the ==docs==](https://example.org) here.\n'
  },
  {
    name: 'across a link',
    source: 'See [the docs](https://example.org) here.\n',
    select: 'docs here',
    expected: 'See ==[the docs](https://example.org) here==.\n'
  },
  {
    name: 'nested emphasis',
    source: 'A ***very* important** point.\n',
    select: 'important point'
  },
  {
    name: 'inside nested emphasis',
    source: 'A ***very* important** point.\n',
    select: 'very'
  },
  {
    name: 'bold in a heading',
    source: '## The **core** idea\n\nBody.\n',
    select: 'core idea',
    expected: '## The ==**core** idea==\n\nBody.\n'
  },
  {
    name: 'bold in a blockquote',
    source: '> A **bold** claim here.\n',
    select: 'bold claim',
    expected: '> A ==**bold** claim== here.\n'
  },
  {
    name: 'bold in a list item',
    source: '- **Term.** Meaning of it.\n- Other.\n',
    select: 'Term. Meaning',
    expected: '- ==**Term.** Meaning== of it.\n- Other.\n'
  },
  { name: 'intraword bold', source: 'foo**bar**baz\n', select: 'bar' },
  {
    name: 'intraword underscores',
    source: 'snake_case_name here\n',
    select: 'case'
  },
  {
    name: 'mid word',
    source: 'Unbelievable results.\n',
    select: 'believ',
    expected: 'Un==believ==able results.\n'
  },
  {
    name: 'repeated phrase, second occurrence',
    source: 'the cat and the cat\n',
    select: 'the cat',
    occurrence: 1,
    expected: 'the cat and ==the cat==\n'
  },
  {
    name: 'soft line break',
    source: 'A long\nline with **bold\ntext** inside.\n',
    select: 'with bold text'
  },
  {
    name: 'bold next to punctuation',
    source: 'He said "**now**" twice.\n',
    select: 'now'
  },
  {
    name: 'bold inside parentheses',
    source: 'Result (**x**) holds.\n',
    select: '(x)'
  },
  {
    name: 'strikethrough',
    source: 'An ~~old~~ new idea.\n',
    select: 'old new'
  },
  {
    name: 'escaped characters',
    source: 'Price is 5\\*3 = 15.\n',
    select: '5*3'
  },
  {
    name: 'multi paragraph',
    source: 'First **para** end.\n\nSecond *para* end.\n',
    select: 'para end.Second para',
    count: 2
  },
  {
    name: 'across list items',
    source: STATELESS,
    select: 'the next.It is bounded',
    count: 2
  },
  {
    name: 'table cells',
    source: '| a | b |\n|---|---|\n| **one** two | three |\n',
    select: 'one two'
  }
];

function sourceAfter(c: ICase): string {
  const range = select(c.source, c.select, c.occurrence);
  return expectOk(planHighlight(analyze(c.source), range, 'yellow', OPTIONS));
}

describe.each(CASES)('highlight $name', c => {
  const after = sourceAfter(c);
  const created = analyze(after).highlights;

  it('produces the expected markdown', () => {
    expect(created).toHaveLength(c.count ?? 1);
    if (c.expected !== undefined) {
      expect(after).toBe(c.expected);
    }
  });

  it('keeps the markdown structure identical', () => {
    expect(structureSignature(analyze(after))).toBe(
      structureSignature(analyze(c.source))
    );
  });

  it.each(RENDERERS)('renders across formatting with %s', (_, render) => {
    const html = renderHighlighted(after, render);
    expect(stripMarks(html)).toBe(render(c.source));
    const marks = markTexts(html);
    expect(marks).toHaveLength(created.length);
    const squash = (text: string) => text.replace(/\s+/g, '');
    expect(squash(marks.join(''))).toContain(squash(c.select));
    expect(html).not.toContain('==');
  });

  it('removes back to the original byte for byte', () => {
    const range = {
      start: created[0].open.start,
      end: created[created.length - 1].close.end
    };
    expect(expectOk(planRemove(analyze(after), range))).toBe(c.source);
  });

  it('removes when the selection only touches part of the highlight', () => {
    const first = created[0].content.start;
    const partial = { start: first, end: first + 1 };
    const removed = expectOk(planRemove(analyze(after), partial));
    expect(analyze(removed).highlights).toHaveLength(created.length - 1);
  });

  it('recolors without touching the formatting', () => {
    const recolored = expectOk(planRecolor(analyze(after), 0, 'pink', OPTIONS));
    expect(structureSignature(analyze(recolored))).toBe(
      structureSignature(analyze(c.source))
    );
    for (const [, render] of RENDERERS) {
      expect(stripMarks(renderHighlighted(recolored, render))).toBe(
        render(c.source)
      );
    }
    const range = { start: 0, end: recolored.length };
    expect(expectOk(planRemove(analyze(recolored), range))).toBe(c.source);
  });
});
