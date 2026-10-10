// @vitest-environment jsdom
import './polyfill';
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import { describe, expect, it, vi } from 'vitest';
import { analyze } from '../../core';
import { renderVerdict } from '../render-guard';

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
