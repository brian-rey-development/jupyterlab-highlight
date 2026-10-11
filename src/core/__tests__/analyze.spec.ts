import { analyze } from '../analyze';
import { visibleString } from './helpers';

interface IFound {
  readonly text: string;
  readonly color: string | null;
  readonly note?: string;
}

function found(source: string): IFound[] {
  return analyze(source).highlights.map(h => ({
    text: h.text,
    color: h.color,
    ...(h.note ? { note: h.note.identifier } : {})
  }));
}

describe('highlight syntax', () => {
  it.each<[string, string, IFound[]]>([
    ['default color', 'a ==b c== d', [{ text: 'b c', color: null }]],
    ['explicit color', '==pink:idea==', [{ text: 'idea', color: 'pink' }]],
    [
      'color with digits and hyphen',
      '==light-blue2:x==',
      [{ text: 'x', color: 'light-blue2' }]
    ],
    [
      'uppercase is not a color',
      '==Note: x==',
      [{ text: 'Note: x', color: null }]
    ],
    [
      'space after colon is not a color',
      '==pink: x==',
      [{ text: 'pink: x', color: null }]
    ],
    [
      'times are not colors',
      '==12:30 meeting==',
      [{ text: '12:30 meeting', color: null }]
    ],
    ['prefix alone is content', '==pink:==', [{ text: 'pink:', color: null }]],
    [
      'across bold',
      '==some **bold** text==',
      [{ text: 'some bold text', color: null }]
    ],
    ['inside bold', '**==bold==**', [{ text: 'bold', color: null }]],
    ['intraword', 'un==believ==able', [{ text: 'believ', color: null }]],
    [
      'two in a row',
      '==a== and ==b==',
      [
        { text: 'a', color: null },
        { text: 'b', color: null }
      ]
    ],
    [
      'soft line break',
      '==first\nsecond==',
      [{ text: 'first second', color: null }]
    ],
    ['heading', '## A ==title==', [{ text: 'title', color: null }]],
    ['list item', '- item ==one==', [{ text: 'one', color: null }]],
    [
      'table cell',
      '| ==a== | b |\n|---|---|\n| c | ==d== |',
      [
        { text: 'a', color: null },
        { text: 'd', color: null }
      ]
    ],
    [
      'blockquote lazy line',
      '> ==quoted\ntext==',
      [{ text: 'quoted text', color: null }]
    ],
    [
      'note reference',
      '==a==[^hl-1]\n\n[^hl-1]: n',
      [{ text: 'a', color: null, note: 'hl-1' }]
    ],
    [
      'dangling note reference',
      '==a==[^missing]',
      [{ text: 'a', color: null, note: 'missing' }]
    ]
  ])('%s', (_, source, expected) => {
    expect(found(source)).toEqual(expected);
  });

  it.each([
    ['opening followed by space', 'a == b == c'],
    ['closing preceded by space', '==a =='],
    ['runs of three', '===a==='],
    ['runs of four', '====a===='],
    ['escaped markers', '\\==a\\=='],
    ['character references', '&#61;&#61;a&#61;&#61;'],
    ['inside inline code', '`==a==`'],
    ['inside fenced code', '```\n==a==\n```'],
    ['inside math', '$a==b==c$'],
    ['inside display math', '$$\n==a==\n$$'],
    ['inside raw html attribute', '<span title="==a==">x</span>'],
    ['across paragraphs', '==a\n\nb=='],
    ['across emphasis boundary', '**==a** b=='],
    ['inside footnote definitions', '[^x]: ==a==']
  ])('ignores %s', (_, source) => {
    expect(found(source)).toEqual([]);
  });
});

describe('notes', () => {
  it('reads multi line definitions and drops continuation indent', () => {
    const analysis = analyze(
      '==a==[^hl-1]\n\n[^hl-1]: First line\n    second\n\n    third\n'
    );
    expect(analysis.definitions.get('hl-1')?.markdown).toBe(
      'First line\nsecond\n\nthird'
    );
  });

  it('matches labels case insensitively', () => {
    const analysis = analyze('==a==[^HL-1]\n\n[^hl-1]: note');
    expect(analysis.highlights[0].note?.identifier).toBe('hl-1');
    expect(analysis.orphans).toEqual([]);
  });

  it('reports unreferenced definitions as orphans', () => {
    const analysis = analyze('text\n\n[^hl-9]: lost note');
    expect(analysis.orphans.map(o => o.identifier)).toEqual(['hl-9']);
  });

  it('counts shared references', () => {
    const analysis = analyze('==a==[^n] ==b==[^n]\n\n[^n]: shared');
    expect(analysis.referenceCounts.get('n')).toBe(2);
    expect(analysis.highlights.map(h => h.note?.identifier)).toEqual([
      'n',
      'n'
    ]);
  });
});

describe('visible text', () => {
  it.each([
    ['markers and notes are hidden', '==pink:a==[^n] b\n\n[^n]: note', 'a b'],
    ['escapes and entities decode', 'a\\*b &amp; c', 'a*b & c'],
    ['inline code keeps its text', 'call `f()` now', 'call f() now'],
    ['math is one opaque token', 'x $a+b$ y', 'x \u0001 y'],
    ['list markers are not text', '1. one\n2. two', 'onetwo'],
    ['astral characters map per code unit', 'emoji 😀 ok', 'emoji 😀 ok']
  ])('%s', (_, source, expected) => {
    expect(visibleString(analyze(source))).toBe(expected);
  });

  it('maps every character back to the source that produced it', () => {
    const source = '> **a** \\* &amp; `c`';
    const analysis = analyze(source);
    const slices = analysis.visible.map(t => source.slice(t.start, t.end));
    expect(slices).toEqual(['a', ' ', '\\*', ' ', '&amp;', ' ', 'c']);
  });
});

describe('highlight text across breaks', () => {
  it.each([
    ['hard break with spaces', '==a  \nb==', 'a b'],
    ['hard break with backslash', '==a\\\nb==', 'a b'],
    ['soft break', '==a\nb==', 'a b'],
    ['crlf hard break', '==a  \r\nb==', 'a b'],
    ['no break', '==ab==', 'ab']
  ])('%s reads as one space', (_, source, text) => {
    expect(analyze(source).highlights[0].text).toBe(text);
  });
});

describe('characters after quote markers', () => {
  it('maps an escaped marker to the escape, not to the quote prefix', () => {
    const source = '> a\n> \\> b';
    const token = analyze(source).visible.find(
      t => t.kind === 'char' && t.char === '>'
    );
    expect([token?.start, token?.end]).toEqual([6, 8]);
  });

  it('maps text after nested prefixes and indentation', () => {
    const source = '> - a\n>   b\n>   \\> c';
    const text = analyze(source).visible.flatMap(t =>
      t.kind === 'char' ? [source.slice(t.start, t.end)] : []
    );
    expect(text.join('')).toBe('a\nb\n\\> c');
  });
});

describe('inline elements the sanitizer drops', () => {
  const textOf = (source: string) =>
    analyze(source)
      .visible.map(t => (t.kind === 'char' ? t.char : ''))
      .join('');

  it('hides script and style content inside a paragraph', () => {
    expect(textOf('x <script>evil</script>evil')).toBe('x evil');
    expect(textOf('x <style>a{}</style>after')).toBe('x after');
    expect(textOf('x <SCRIPT type="a">evil</SCRIPT>after')).toBe('x after');
  });

  it('maps a selection to the text after the script, not inside it', () => {
    const source = 'x <script>evil</script>evil';
    const letter = analyze(source).visible.find(t => t.start > 2);
    expect(letter?.start).toBe(source.length - 4);
  });

  it('keeps template text, as the sanitizer keeps it', () => {
    expect(textOf('x <template>kept</template>')).toBe('x kept');
  });
});
