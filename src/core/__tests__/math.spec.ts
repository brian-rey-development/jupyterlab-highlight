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
  'Windows\r\nline $a$\r\n\r\n$b$'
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
      '='
    );
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 30 }), parts => {
        const text = parts.join('');
        expect(ours(text)).toEqual(jupyterLabMath(text));
      }),
      { numRuns: 2000 }
    );
  });
});
