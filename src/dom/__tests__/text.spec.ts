// @vitest-environment jsdom
import fc from 'fast-check';
import { alignRendered, mapRenderedRange } from '../../core/align';
import { analyze } from '../../core/analyze';
import { renderSource } from '../../core/transform';
import {
  markdownDocument,
  proseDocument
} from '../../core/__tests__/arbitraries';
import { isPortable } from '../../core/__tests__/helpers';
import { removeMath } from '@jupyterlab/rendermime/lib/latex.js';
import { Marked } from 'marked';
import { renderedTokens, selectedTokenRange, tokenChars } from '../text';

const marked = new Marked({ gfm: true });

function markdownToHtml(markdown: string): string {
  const html = marked.parse(markdown, { async: false });
  if (typeof html !== 'string') {
    throw new Error('marked returned a promise for a synchronous parse');
  }
  return html;
}

function present<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error('expected a value');
  }
  return value;
}

/** JupyterLab's pipeline with math already typeset into opaque elements. */
function typeset(markdown: string): string {
  const parts = removeMath(markdown);
  const html = markdownToHtml(parts.text);
  return html.replace(/@@\d+@@/g, '<mjx-container>math</mjx-container>');
}

function mount(markdown: string): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = typeset(renderSource(analyze(markdown)));
  document.body.replaceChildren(host);
  return host;
}

function squash(text: string): string {
  return text.replace(/\s+/g, '');
}

function domRange(host: HTMLElement, first: number, last: number): Range {
  const tokens = renderedTokens(host);
  const range = document.createRange();
  range.setStart(tokens[first].start.node, tokens[first].start.offset);
  range.setEnd(tokens[last].end.node, tokens[last].end.offset);
  return range;
}

describe('rendered text', () => {
  it('reads text, skips heading anchors and makes math opaque', () => {
    const host = document.createElement('div');
    host.innerHTML =
      '<h2>Title<a class="jp-InternalAnchorLink">¶</a></h2><p>a <mjx-container>x</mjx-container> b</p>';
    expect(tokenChars(renderedTokens(host))).toEqual([
      ...'Title',
      'a',
      ' ',
      null,
      ' ',
      'b'
    ]);
  });

  it('finds the tokens covered by a DOM range', () => {
    const host = mount('Some **bold** text\n');
    const tokens = renderedTokens(host);
    const range = domRange(host, 2, 7);
    expect(selectedTokenRange(tokens, range)).toEqual({ first: 2, last: 7 });
    const element = document.createRange();
    element.selectNodeContents(present(host.querySelector('strong')));
    expect(selectedTokenRange(tokens, element)).toEqual({ first: 5, last: 8 });
  });

  it('returns null for a collapsed range', () => {
    const host = mount('abc\n');
    const range = document.createRange();
    range.setStart(present(host.firstChild?.firstChild), 1);
    expect(selectedTokenRange(renderedTokens(host), range)).toBeNull();
  });
});

function mapsFaithfully(
  source: string,
  a: number,
  b: number
): boolean | 'unmapped' {
  const host = mount(source);
  const tokens = renderedTokens(host);
  if (tokens.length === 0) {
    return true;
  }
  const [first, last] = [a % tokens.length, b % tokens.length].sort(
    (x, y) => x - y
  );
  const selected = selectedTokenRange(tokens, domRange(host, first, last));
  const analysis = analyze(source);
  const chars = tokenChars(tokens);
  const map = alignRendered(chars, analysis.visible);
  if (!selected || !map) {
    return 'unmapped';
  }
  const range = mapRenderedRange(
    chars,
    map,
    analysis.visible,
    selected.first,
    selected.last
  );
  if (typeof range === 'string') {
    return range === 'blank' ? true : 'unmapped';
  }
  const domText = chars
    .slice(selected.first, selected.last + 1)
    .map(c => c ?? '')
    .join('');
  const sourceText = analysis.visible
    .filter(t => t.start >= range.start && t.end <= range.end)
    .map(t => (t.kind === 'char' ? t.char : ''))
    .join('');
  return squash(sourceText) === squash(domText) || !isPortable(source);
}

describe('selection to source mapping on real marked output', () => {
  it.each([
    ['prose', proseDocument, 0.99],
    ['adversarial markdown', markdownDocument, 0.9]
  ] as const)(
    'maps %s selections back to exactly the selected source',
    (_, documents, minimum) => {
      let unmapped = 0;
      const runs = 400;
      fc.assert(
        fc.property(documents, fc.nat(), fc.nat(), (source, a, b) => {
          const outcome = mapsFaithfully(source, a, b);
          unmapped += outcome === 'unmapped' ? 1 : 0;
          return outcome !== false;
        }),
        { numRuns: runs }
      );
      expect(1 - unmapped / runs).toBeGreaterThanOrEqual(minimum);
    }
  );
});
