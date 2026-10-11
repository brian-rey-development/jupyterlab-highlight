import fc from 'fast-check';

export const PROPERTY_RUNS = Number(process.env.PROPERTY_RUNS ?? 400);

const FRAGMENTS = [
  '\t',
  '>\t',
  '-\t',
  '\t\t',
  ' ',
  '  ',
  '\n',
  '\n\n',
  '\r\n',
  '\r',
  '"',
  "'",
  '> ',
  '>',
  '- ',
  '* ',
  '1. ',
  '- [ ] ',
  '<div>',
  '</div>',
  '<?',
  '<!--',
  '-->',
  '<a href="x">',
  '<http://x.y>',
  '&amp;',
  '&#35;',
  '&nope;',
  '$x$',
  '$$',
  '\\(',
  '`',
  '``',
  '```\n',
  '~~~\n',
  '[^a]',
  '[^a]: n',
  '[^hl-1]: note',
  '[^hl-2]',
  '==',
  '==red:',
  '*',
  '**',
  '_',
  '~~',
  '[',
  ']',
  '(u)',
  '![i](u)',
  '\\',
  '---',
  '===',
  '|',
  '|---|',
  'word',
  'two words',
  '😀',
  '\ud83d',
  '\ude00',
  ' '
];

const fragment = fc.constantFrom(...FRAGMENTS);

export const soup = fc
  .array(fragment, { minLength: 0, maxLength: 24 })
  .map(parts => parts.join(''));

export const soupWithOrphans = fc
  .array(
    fc.oneof(
      { weight: 6, arbitrary: fragment },
      { weight: 1, arbitrary: fc.constant('\n\n[^o]: orphan\n\n') },
      { weight: 1, arbitrary: fc.constant('\n[^o]: orphan\n') },
      {
        weight: 1,
        arbitrary: fc.constant('==x==[^hl-1]\n\n[^hl-1]: n [^hl-2]\n')
      }
    ),
    { minLength: 0, maxLength: 24 }
  )
  .map(parts => parts.join(''));

const NOTE_BLOCKS = [
  'text ==a b==[^hl-1] more',
  'x ==c==[^hl-2] y ==z==',
  'plain words',
  '---',
  '[^o]: orphan',
  '[^hl-1]: note body',
  '[^hl-1]: note [^hl-2]',
  '[^hl-2]: second',
  '> quote ==q==',
  '==w== and [^o]'
];

export const noteDocument = fc
  .array(
    fc.record({
      block: fc.constantFrom(...NOTE_BLOCKS),
      gap: fc.constantFrom('\n\n', '\n', '\n\n\n')
    }),
    { minLength: 1, maxLength: 7 }
  )
  .map(parts => parts.map(p => p.block + p.gap).join(''));
