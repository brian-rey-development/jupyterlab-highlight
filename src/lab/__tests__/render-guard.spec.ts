import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import { marked } from 'marked';
import { marked as marked4 } from 'marked4';
import { describe, expect, it, vi } from 'vitest';
import { analyze, planHighlight } from '../../core';
import {
  MAX_WINDOWED_BLOCKS,
  renderVerdict,
  WHOLE_DOCUMENT_LIMIT
} from '../render-guard';

vi.mock('@jupyterlab/rendermime', () => ({
  removeMath: (text: string) => ({ text, math: [] })
}));

const before = analyze('hello world');
const after = analyze('==hello== world');

function parserOf(
  render: (markdown: string) => Promise<string>
): IRenderMime.IMarkdownParser {
  return { render };
}

describe('renderVerdict', () => {
  it('accepts a change that renders the same without highlight tags', async () => {
    const parser = parserOf(async markdown => `<p>${markdown}</p>`);
    expect(await renderVerdict(parser, before, after)).toBe('same');
  });

  it('rejects a change the parser renders differently', async () => {
    let calls = 0;
    const parser = parserOf(async () => `render ${(calls += 1)}`);
    expect(await renderVerdict(parser, before, after)).toBe('different');
  });

  it('cannot run without a parser and says so', async () => {
    expect(await renderVerdict(null, before, after)).toBe('unchecked');
  });

  it('treats blocks that do not line up as different, parser or not', async () => {
    const split = analyze('hello\n\nworld');
    expect(await renderVerdict(null, before, split)).toBe('different');
  });

  it('lets a parser failure through for the caller to report', async () => {
    const parser = parserOf(() => Promise.reject(new Error('boom')));
    await expect(renderVerdict(parser, before, after)).rejects.toThrow('boom');
  });
});

const OPTIONS = { defaultColor: 'yellow', notePrefix: 'hl-' };
const FILLER = 'filler paragraph.\n\n'.repeat(
  Math.ceil(WHOLE_DOCUMENT_LIMIT / 'filler paragraph.\n\n'.length) + 1
);

function highlighted(source: string, phrase: string) {
  const before = analyze(source);
  const start = source.indexOf(phrase);
  const range = { start, end: start + phrase.length };
  const result = planHighlight(before, range, 'green', OPTIONS);
  if (!result.ok) {
    throw new Error(result.reason);
  }
  return { before, after: analyze(result.source) };
}

const REPRO_DEFINITION_THEN_INDENT = '[x]: /u\n    indented\nthe cat';
const REPRO_LATER_DEFINITION = '[x][\n\n[x]: /u\nthethe';

describe.each([
  ['marked', (text: string) => marked.parse(text, { async: false })],
  ['marked 4', (text: string) => marked4.parse(text)]
])('context dependent rendering with %s', (_, parse) => {
  const parser = parserOf(async markdown => parse(markdown));

  it.each([
    [
      'an indented line after a definition',
      REPRO_DEFINITION_THEN_INDENT,
      'indented'
    ],
    [
      'a later definition that turns brackets into a link',
      REPRO_LATER_DEFINITION,
      '['
    ]
  ])('refuses %s in a small document', async (_name, source, phrase) => {
    const { before, after } = highlighted(source, phrase);
    expect(await renderVerdict(parser, before, after)).toBe('different');
  });

  it.each([
    [
      'an indented line after a definition',
      REPRO_DEFINITION_THEN_INDENT,
      'indented'
    ],
    [
      'a later definition that turns brackets into a link',
      REPRO_LATER_DEFINITION,
      '['
    ]
  ])('refuses %s in a large document', async (_name, source, phrase) => {
    const { before, after } = highlighted(`${FILLER}${source}`, phrase);
    expect(before.source.length).toBeGreaterThan(WHOLE_DOCUMENT_LIMIT);
    expect(await renderVerdict(parser, before, after)).toBe('different');
  });

  it('still accepts an ordinary highlight', async () => {
    const small = highlighted('a plain sentence here', 'plain');
    expect(await renderVerdict(parser, small.before, small.after)).toBe('same');
    const large = highlighted(`${FILLER}a plain sentence`, 'plain');
    expect(await renderVerdict(parser, large.before, large.after)).toBe('same');
  });
});

describe('render cost', () => {
  function counting() {
    const render = vi.fn(async (markdown: string) => `<p>${markdown}</p>`);
    return { parser: parserOf(render), render };
  }

  it('renders a small document once before and once after', async () => {
    const { parser, render } = counting();
    const many = Array.from({ length: 10 }, () => 'word').join('\n\n');
    const marked10 = many.replace(/word/g, '==word==');
    expect(await renderVerdict(parser, analyze(many), analyze(marked10))).toBe(
      'same'
    );
    expect(render).toHaveBeenCalledTimes(2);
  });

  function blocks(count: number, mark: boolean): string {
    const block = mark ? '==word==' : 'word';
    return `${FILLER}${Array.from({ length: count }, () => block).join('\n\n')}`;
  }

  it('renders only the changed blocks of a large document', async () => {
    const { parser, render } = counting();
    const before = analyze(blocks(MAX_WINDOWED_BLOCKS, false));
    const after = analyze(blocks(MAX_WINDOWED_BLOCKS, true));
    expect(await renderVerdict(parser, before, after)).toBe('same');
    expect(render).toHaveBeenCalledTimes(MAX_WINDOWED_BLOCKS * 2);
  });

  it('refuses a large document with too many changed blocks', async () => {
    const { parser, render } = counting();
    const before = analyze(blocks(MAX_WINDOWED_BLOCKS + 1, false));
    const after = analyze(blocks(MAX_WINDOWED_BLOCKS + 1, true));
    expect(await renderVerdict(parser, before, after)).toBe('different');
    expect(render).not.toHaveBeenCalled();
  });

  it('refuses a large document whose definitions changed', async () => {
    const { parser } = counting();
    const before = analyze(`${FILLER}[x]: /a\n\nword`);
    const after = analyze(`${FILLER}[x]: /b\n\n==word==`);
    expect(await renderVerdict(parser, before, after)).toBe('different');
  });

  it('gives each large block the definitions of the document', async () => {
    const { parser, render } = counting();
    const before = analyze(`${FILLER}word\n\n[x]: /a`);
    const after = analyze(`${FILLER}==word==\n\n[x]: /a`);
    await renderVerdict(parser, before, after);
    expect(render.mock.calls.every(([text]) => text.includes('[x]: /a'))).toBe(
      true
    );
  });
});
