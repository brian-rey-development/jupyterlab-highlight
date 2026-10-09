import fc from 'fast-check';

const WORDS = [
  'the',
  'cat',
  'model',
  'context',
  'is',
  'stateless',
  'a',
  'call',
  'x1',
  'naïve',
  'emoji😀',
  'ok:go'
];

const word = fc.constantFrom(...WORDS);
const phrase = fc
  .array(word, { minLength: 1, maxLength: 3 })
  .map(ws => ws.join(' '));

const inline = fc.oneof(
  { weight: 6, arbitrary: phrase },
  { weight: 2, arbitrary: phrase.map(p => `**${p}**`) },
  { weight: 2, arbitrary: phrase.map(p => `*${p}*`) },
  { weight: 1, arbitrary: phrase.map(p => `_${p}_`) },
  { weight: 1, arbitrary: phrase.map(p => `***${p}* more**`) },
  { weight: 1, arbitrary: word.map(w => `\`${w}()\``) },
  {
    weight: 1,
    arbitrary: phrase.map(p => `[${p}](https://example.org/${p.length})`)
  },
  { weight: 1, arbitrary: phrase.map(p => `~~${p}~~`) },
  {
    weight: 1,
    arbitrary: fc.constantFrom(
      '\\*',
      '&amp;',
      '5 \\= 5',
      '"',
      '(',
      ')',
      ',',
      '.',
      "'s"
    )
  },
  { weight: 1, arbitrary: fc.constantFrom('$x+1$', '$a = b$') },
  { weight: 1, arbitrary: word.map(w => `foo**${w}**bar`) },
  { weight: 1, arbitrary: word.map(w => `**${w}**~~${w}~~`) },
  { weight: 1, arbitrary: word.map(w => `"**${w}**"`) },
  { weight: 1, arbitrary: word.map(w => `snake_${w}_case`) },
  { weight: 1, arbitrary: word.map(w => `<b>${w}</b>`) },
  {
    weight: 1,
    arbitrary: fc.constantFrom('&#61;&#61;', '\\==', 'a == b', '====')
  },
  { weight: 1, arbitrary: phrase.map(p => `==${p}==`) },
  { weight: 1, arbitrary: phrase.map(p => `==pink:**${p}**==`) },
  { weight: 1, arbitrary: word.map(w => `==${w}==[^n${w.length}]`) }
);

const separator = fc.constantFrom(' ', ' ', ' ', '', '\n', '  \n', '\\\n');

const inlineRun = fc
  .array(fc.tuple(inline, separator), { minLength: 1, maxLength: 6 })
  .map(parts =>
    parts
      .map(([text, sep]) => text + sep)
      .join('')
      .trim()
  )
  .filter(text => text.length > 0);

const block = fc.oneof(
  { weight: 5, arbitrary: inlineRun },
  { weight: 1, arbitrary: inlineRun.map(t => `## ${t.replace(/\n/g, ' ')}`) },
  { weight: 1, arbitrary: inlineRun.map(t => `> ${t.replace(/\n/g, '\n> ')}`) },
  {
    weight: 2,
    arbitrary: fc
      .array(inlineRun, { minLength: 1, maxLength: 3 })
      .map(items =>
        items.map((t, i) => `${i + 1}. ${t.replace(/\n/g, '\n   ')}`).join('\n')
      )
  },
  { weight: 1, arbitrary: word.map(w => `\`\`\`\n${w} == ${w}\n\`\`\``) },
  {
    weight: 1,
    arbitrary: fc
      .tuple(inlineRun, inlineRun)
      .map(
        ([a, b]) =>
          `| h1 | h2 |\n|---|---|\n| ${a.replace(/\n/g, ' ')} | ${b.replace(/\n/g, ' ')} |`
      )
  },
  {
    weight: 1,
    arbitrary: fc.constantFrom(
      '[^n3]: A note on *cat*.',
      '[^n5]: Two\n\n    paragraphs.'
    )
  }
);

/** Small but syntactically rich markdown documents. */
export const markdownDocument = fc
  .tuple(fc.array(block, { minLength: 1, maxLength: 4 }), fc.boolean())
  .map(([blocks, crlf]) => {
    const text = `${blocks.join('\n\n')}\n`;
    return crlf ? text.replace(/\n/g, '\r\n') : text;
  });

export const COLORS = ['yellow', 'green', 'pink'] as const;

const sentence = fc
  .array(
    fc.oneof(
      { weight: 8, arbitrary: word },
      { weight: 2, arbitrary: phrase.map(p => `**${p}**`) },
      { weight: 2, arbitrary: phrase.map(p => `*${p}*`) },
      { weight: 1, arbitrary: word.map(w => `\`${w}\``) },
      { weight: 1, arbitrary: phrase.map(p => `[${p}](https://example.org)`) },
      { weight: 1, arbitrary: phrase.map(p => `**${p}.**`) },
      { weight: 1, arbitrary: phrase.map(p => `"${p}"`) },
      { weight: 1, arbitrary: phrase.map(p => `(${p})`) },
      { weight: 1, arbitrary: word.map(w => `${w},`) }
    ),
    { minLength: 3, maxLength: 14 }
  )
  .map(parts => `${parts.join(' ')}.`);

/** Ordinary prose, with formatting separated by spaces and punctuation. */
export const proseDocument = fc
  .array(
    fc.oneof(
      { weight: 4, arbitrary: sentence },
      { weight: 1, arbitrary: sentence.map(s => `## ${s}`) },
      { weight: 1, arbitrary: sentence.map(s => `> ${s}`) },
      {
        weight: 2,
        arbitrary: fc
          .array(sentence, { minLength: 1, maxLength: 3 })
          .map(items => items.map((s, i) => `${i + 1}. ${s}`).join('\n'))
      }
    ),
    { minLength: 1, maxLength: 4 }
  )
  .map(blocks => `${blocks.join('\n\n')}\n`);
