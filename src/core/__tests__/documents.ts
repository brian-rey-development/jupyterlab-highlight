import { repeatedTo } from './adversarial';

const SECTION = [
  '## Section',
  '',
  'Intro text with **bold**, *italic*, `inline_code()` and a [link](https://example.org/a_b) to read.',
  'A second line of the same paragraph with snake_case_names and a footnote.[^note]',
  '',
  '- first item with [a link](https://example.org)',
  '  - nested item with `code`',
  '  - another nested item',
  '- second item',
  '',
  '> A short quotation that spans',
  '> two lines.',
  '',
  '| name | value | note |',
  '| ---- | ----- | ---- |',
  '| a    | 1     | one  |',
  '| b    | 2     | two  |',
  '',
  '```python',
  'def total(items):',
  '    return sum(i.price * i.count for i in items if i.ok)',
  '```',
  '',
  '1. step one',
  '2. step two',
  '',
  '[^note]: The footnote text.',
  '',
  ''
].join('\n');

const CODE_LINE = 'const value_one = items[index] * factor; // <div class="x">';

export function readmeLike(length: number): string {
  return repeatedTo(SECTION, length - SECTION.length).replace(/\n+$/, '\n');
}

export function withLongFence(lines: number): string {
  const code = Array.from({ length: lines }, (_, i) => `${CODE_LINE} ${i}`);
  const prose = readmeLike(4_000);
  return `${prose}\n\`\`\`ts\n${code.join('\n')}\n\`\`\`\n\n${prose}`;
}

export function wideTable(rows: number): string {
  const body = Array.from(
    { length: rows },
    (_, i) => `| row ${i} | [link](https://example.org/${i}) | **bold** ${i} |`
  );
  return ['| a | b | c |', '| - | - | - |', ...body].join('\n');
}

export function tightList(items: number): string {
  return Array.from({ length: items }, (_, i) => `- item ${i} text`).join('\n');
}

export function looseList(items: number): string {
  return Array.from({ length: items }, (_, i) => `- item ${i} text`).join(
    '\n\n'
  );
}

export function nestedOutline(groups: number): string {
  const group = (i: number) =>
    `- group ${i}\n  - child a\n  - child b\n    - leaf\n`;
  return Array.from({ length: groups }, (_, i) => group(i)).join('');
}

export function longProse(lines: number, width: number): string {
  const line = repeatedTo('words and more words, ', width);
  return Array.from({ length: lines }, () => line).join('\n');
}

export function manyParagraphs(count: number): string {
  return Array.from({ length: count }, (_, i) => `paragraph ${i}`).join('\n\n');
}

export function manyHeadings(count: number): string {
  return Array.from({ length: count }, (_, i) =>
    i % 2 === 0
      ? `# Heading ${i}\n\ntext\n`
      : `Heading ${i}\n---------\n\ntext\n`
  ).join('\n');
}
