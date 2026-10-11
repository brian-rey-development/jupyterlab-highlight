import { LIMITS, SPLICE_WEIGHT } from '../cost';

export function repeatedTo(unit: string, length: number): string {
  return unit.repeat(Math.ceil(length / unit.length)).slice(0, length);
}

export interface IGenerator {
  readonly name: string;
  readonly build: (length: number) => string;
}

export const UNITS: ReadonlyArray<readonly [string, string]> = [
  ['setext equals', 'a\n=\n'],
  ['bare equals lines', '=\n'],
  ['setext dashes', 'a\n---\n'],
  ['thematic dashes', '-\n'],
  ['quote paragraphs', '> a\n\n'],
  ['nested list starts', '- - a\n'],
  ['nested quote starts', '> > a\n'],
  ['lazy quote lines', '> a\ny\n'],
  ['lazy list lines', '- a\ny\n'],
  ['lazy footnote lines', '[^a]: x\ny\n'],
  ['footnote definitions', '[^a]: x\n'],
  ['footnote references', '[^a] '],
  ['html pi openers', 'a <? '],
  ['html comment openers', 'a <!-- '],
  ['html declaration openers', 'a <!A '],
  ['html cdata openers', 'a <![CDATA[ '],
  ['unclosed tags per line', '<a\n'],
  ['unclosed tags inline', '<a '],
  ['tag with attribute', '<a b="'],
  ['html block starts', '<div>\n'],
  ['fence lookalike in html', '<!--\n```\n-->\n\n*a** '],
  ['emphasis star runs', '*a** '],
  ['emphasis underscore runs', '_a__ '],
  ['strikethrough runs', '~a~~ '],
  ['mixed emphasis', '*_~a '],
  ['nested emphasis', '*a **b '],
  ['link openers', '[a]('],
  ['image openers', '![a]('],
  ['reference links', '[a][b] '],
  ['link brackets only', '[a] '],
  ['bracket soup', '[[]'],
  ['unclosed opener then lines', '[x\nw\n'],
  ['unclosed image opener then lines', '![x\nword\n'],
  ['unclosed footnote opener then lines', '[^x\nword\n'],
  ['escaped markers', '\\==a\\== '],
  ['highlight pairs', '==a== '],
  ['highlight runs', '== '],
  ['equals runs', '='],
  ['entities', '&amp; '],
  ['numeric entities', '&#x41; '],
  ['broken entities', '&#x '],
  ['autolinks', '<http://x.y> '],
  ['bare urls', 'http://x.y '],
  ['emails', 'a@b.c '],
  ['backtick opens', '`a '],
  ['backtick runs', '``a '],
  ['backtick pairs', '`a` '],
  ['fence openers', '```\n'],
  ['tilde fences', '~~~\n'],
  ['indented code', '    a\n'],
  ['table rows', '| a | b |\n'],
  ['table with header', '| a |\n|---|\n| b |\n'],
  ['headings', '# a\n'],
  ['ordered items', '1. a\n'],
  ['task items', '- [ ] a\n'],
  ['space runs', '    '],
  ['tab runs', '\t'],
  ['tab quotes', '>\t'],
  ['trailing spaces', 'a  \n'],
  ['blank lines', '\n'],
  ['space only lines', ' \n'],
  ['crlf lines', 'a\r\n'],
  ['lone cr lines', 'a\r'],
  ['crlf setext', 'a\r\n=\r\n'],
  ['crlf quotes', '> a\r\ny\r\n'],
  ['math dollars', '$a '],
  ['math blocks', '$$\na\n'],
  ['frontmatter dashes', '---\n'],
  ['backslash runs', '\\'],
  ['hard breaks', 'a\\\n'],
  ['star lines', '*\n'],
  ['plus lines', '+ a\n'],
  ['dash space lines', '- \n'],
  ['empty quote lines', '>\n'],
  ['empty quote paragraphs', '>\n\n'],
  ['underscore lines', '_\n'],
  ['pipe runs', '|'],
  ['colon runs', ':'],
  ['angle runs', '<'],
  ['close angle runs', '>'],
  ['paren runs', '('],
  ['single quote runs', "'"],
  ['double quote runs', '"'],
  ['nbsp words', 'a '],
  ['emoji words', '😀 '],
  ['link ref definitions', '[a]: x\n'],
  ['lazy link ref definitions', '[a]: x\ny\n'],
  ['list item paragraphs', '- a\n\n'],
  ['nested lists indented', '- a\n  - b\n    - c\n'],
  ['definition with body', '[^a]: x\n\n    y\n\n'],
  ['unmatched closers', ']'],
  ['reference pairs', '[a][b'],
  ['code and brackets', '`[` ]'],
  ['definitions and references', '[a]: b\n[a] '],
  ['nested brackets then closers', '[[[[[[[[[[]]]]]]]]]]'],
  ['nested footnote labels', '[^a [^b [^c '],
  ['task checkboxes', '- [ ] a\n- [x] b\n'],
  ['autolink paragraphs', '<http://x.y>\n\n']
];

export const GENERATORS: readonly IGenerator[] = UNITS.map(
  ([name, unit]): IGenerator => ({
    name,
    build: length => repeatedTo(unit, length)
  })
);

const FILLER = 'a b\n\n';

function padded(length: number, tail: string): string {
  return repeatedTo(FILLER, Math.max(length - tail.length, 0)) + tail;
}

function units(unit: string, count: number): string {
  return unit.repeat(count);
}

function underCap(counted: number, cap: number): number {
  return Math.floor((cap - 1) / counted);
}

function underBudget(length: number, weight: number): number {
  return Math.floor(LIMITS.spliceWork / length / weight) - 1;
}

function afterPrefix(length: number, prefix: string, unit: string): string {
  return prefix + repeatedTo(unit, Math.max(length - prefix.length, 0));
}

const BLOCK_UNITS: ReadonlyArray<readonly [string, string, number]> = [
  ['setext', 'a\n=\n', SPLICE_WEIGHT.setext],
  ['quote paragraphs', '> a\n\n', SPLICE_WEIGHT.quote],
  ['list quotes', '- > a\n', SPLICE_WEIGHT.quote],
  ['nested lists', '1. - a\n', SPLICE_WEIGHT.list],
  ['lists then text', '- a\n\ntext\n\n', SPLICE_WEIGHT.list],
  ['lists then rules', '- a\n---\n', SPLICE_WEIGHT.list + SPLICE_WEIGHT.setext]
];

const COUNTED: ReadonlyArray<readonly [string, string, number, number]> = [
  ['emphasis in one run', '*a** ', 3, LIMITS.runEmphasis],
  ['emphasis in one run underscores', '_a__ ', 3, LIMITS.runEmphasis],
  ['declarations in one run', 'a <? ', 1, LIMITS.runDeclarations],
  ['comment openers in one run', 'a <!-- ', 1, LIMITS.runDeclarations],
  ['tags in one run', 'a <a ', 1, LIMITS.runTags],
  ['unclosed tags per line', '<a\n', 1, LIMITS.runTags],
  ['ticks in one run', '`a ', 1, LIMITS.runTicks],
  ['closers in one document', 'a] ', 1, LIMITS.docClosers]
];

const BELOW_LIMITS: IGenerator[] = [
  ...COUNTED.map(([name, unit, counted, cap]): IGenerator => ({
    name: `just under: ${name}`,
    build: length => padded(length, units(unit, underCap(counted, cap)))
  })),
  {
    name: 'just under: lazy lines in one run',
    build: length => padded(length, '> a\n' + units('y\n', LIMITS.runLazy - 2))
  },
  {
    name: 'just under: lazy list lines in one run',
    build: length => padded(length, '- a\n' + units('y\n', LIMITS.runLazy - 2))
  },
  {
    name: 'just under: lazy footnote lines in one run',
    build: length =>
      padded(length, '[^a]: x\n' + units('y\n', LIMITS.runLazy - 2))
  },
  {
    name: 'just under: emphasis across many runs',
    build: length => {
      const first = units('*a** ', underCap(3, LIMITS.runEmphasis));
      const rest = units('*a** ', underCap(3, LIMITS.docEmphasis) - 1666);
      return padded(length, `${first}\n\n${rest}`);
    }
  },
  ...BLOCK_UNITS.map(([name, unit, weight]): IGenerator => ({
    name: `just under: ${name} budget`,
    build: length => padded(length, units(unit, underBudget(length, weight)))
  }))
];

const EVERYTHING_UNDER: IGenerator = {
  name: 'just under: every limit in one document',
  build: length =>
    [
      '> a\n' + units('y\n', LIMITS.runLazy / 2),
      units('*a** ', underCap(3, LIMITS.docEmphasis) / 2),
      units('a <? ', LIMITS.docDeclarations / 3),
      units('a <a ', LIMITS.docTags / 3),
      units('`a ', LIMITS.docTicks / 3),
      units('> a\n\n', underBudget(length, SPLICE_WEIGHT.quote) / 2)
    ]
      .join('\n\n')
      .slice(0, length)
};

const AFTER_PREFIX: IGenerator[] = [
  {
    name: 'html fence lookalike then emphasis',
    build: length => afterPrefix(length, '<!--\n```\n-->\n\n', '*a** ')
  },
  {
    name: 'dense filler then setext',
    build: length => afterPrefix(length, padded(length >> 1, ''), 'a\n=\n')
  },
  {
    name: 'dense filler then quotes',
    build: length => afterPrefix(length, padded(length >> 1, ''), '> a\n\n')
  },
  {
    name: 'dense filler then lazy lines',
    build: length => afterPrefix(length, '> a\n', 'y\n')
  }
];

export const ALL_GENERATORS: readonly IGenerator[] = [
  ...GENERATORS,
  ...AFTER_PREFIX,
  EVERYTHING_UNDER,
  ...BELOW_LIMITS
];
