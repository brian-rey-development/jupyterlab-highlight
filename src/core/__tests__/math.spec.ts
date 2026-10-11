import { removeMath } from '@jupyterlab/rendermime/lib/latex.js';
import fc from 'fast-check';
import { findMathRanges } from '../math';

/** The math strings JupyterLab extracts, in the form removeMath stores them. */
function jupyterLabMath(text: string): string[] {
  return removeMath(text).math;
}

function ours(text: string): string[] {
  const escape = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return findMathRanges(text).map(r =>
    escape(text.slice(r.start, r.end).replace(/\r\n?/g, '\n'))
  );
}

const CASES = [
  'Inline $a+b$ and display $$x^2$$.',
  'Escaped \\$ dollars $5 and $6',
  'Braces ${a}$ and $\\{b\\}$',
  'Environments \\begin{align}a&=b\\end{align} done',
  'Starred \\begin{equation*}x\\end{equation*}',
  'Double backslash \\\\(x\\\\) and \\\\[y\\\\]',
  'Unclosed $a and more',
  'Paragraph $a\n\nb$ break',
  'Code `$a$` spans and $b$',
  'Before code$`x`$ masks',
  '```\n$a$\n```\nthen $b$',
  '~~~\n$a$\n~~~\n$c$',
  'Placeholders @@1@@ are math',
  'Windows\r\nline $a$\r\n\r\n$b$',
  'Longer opener ```a``$b$',
  'Escaped opener \\``a`$b$`',
  'Lone CR $a\r\rb$ then $c$',
  'Lone CR single $a\rb$',
  'Tilde fence closed by a shorter one\n~~~~\n$a$\n~~~\n$b$',
  'Tilde fence with trailing ticks\n~~~\n$a$\n~~~```\n$b$',
  'Backtick fence closed by a longer run\n```\n$a$\n`````\n$b$',
  'Windows fence\r\n```\r\n$a$\r\n```\r\n$b$',
  'Info with ticks is no fence\n```a`b\n$a$\n```\n$b$',
  'Indented fence is no fence\n ```\n$a$\n ```\n$b$'
];

describe('math ranges mirror JupyterLab', () => {
  it.each(CASES)('%s', text => {
    expect(ours(text)).toEqual(jupyterLabMath(text));
  });

  it('agrees on generated text', () => {
    const piece = fc.constantFrom(
      '$',
      '$$',
      'a',
      ' ',
      '\n',
      '\n\n',
      '{',
      '}',
      '\\$',
      '`',
      '```\n',
      '\\begin{x}',
      '\\end{x}',
      '\\\\(',
      '\\\\)',
      '=',
      '``',
      '```',
      '\\',
      '\r\n',
      '~',
      '~~~',
      '~~~\n',
      '\r',
      '```\n',
      '````\n',
      '~~~~\n',
      '\u2028',
      '$ '
    );
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 30 }), parts => {
        const text = parts.join('');
        expect(ours(text)).toEqual(jupyterLabMath(text));
      }),
      { numRuns: 20000 }
    );
  });

  it('agrees on backtick heavy generated text', () => {
    const piece = fc.constantFrom(
      '`',
      '``',
      '```',
      '$',
      'a',
      '\\',
      '\n',
      ' ',
      '$$'
    );
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 40 }), parts => {
        const text = parts.join('');
        expect(ours(text)).toEqual(jupyterLabMath(text));
      }),
      { numRuns: 30000 }
    );
  });

  it('masks hostile backtick runs in linear time', () => {
    const climbing = Array.from({ length: 200 }, (_, i) => '`'.repeat(i + 1))
      .join('a ')
      .slice(0, 20_000);
    const start = performance.now();
    findMathRanges(climbing);
    findMathRanges('`a '.repeat(7000));
    findMathRanges('\\' + '`'.repeat(20_000));
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it.each([
    ['backtick openers that never close', '```\n'.repeat(60_000)],
    ['tilde openers that never close', '~~~\n'.repeat(60_000)],
    [
      'climbing tilde runs',
      Array.from({ length: 300 }, (_, i) => `${'~'.repeat(i + 3)}\n`).join('')
    ],
    [
      'climbing backtick runs',
      Array.from({ length: 300 }, (_, i) => `${'`'.repeat(i + 3)}\n`).join('')
    ]
  ])('masks %s in linear time', (_, text) => {
    const start = performance.now();
    findMathRanges(text);
    expect(performance.now() - start).toBeLessThan(300);
  });
});
