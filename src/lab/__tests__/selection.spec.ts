// @vitest-environment jsdom
import './polyfill';
import { describe, expect, it, vi } from 'vitest';
import { RenderedHosts } from '../renderer';
import { capture, textSegment } from '../selection';
import type { IMarkdownSource } from '../sources';
import { fakeAdapter, fakeSource } from './fakes';

vi.mock('@jupyterlab/rendermime', () => ({
  MimeModel: class {},
  RenderedMarkdown: class {}
}));

const FRONT_MATTER = '---\na: 1\n---\n';

function hostedSource(
  text: string,
  host: HTMLElement | null,
  index = 0,
  isCell = false
): IMarkdownSource {
  return { ...fakeSource(text, index, isCell), host: () => host };
}

function renderedHost(markup: string): HTMLElement {
  const host = document.createElement('div');
  host.className = 'jp-RenderedMarkdown';
  host.innerHTML = markup;
  return host;
}

describe('textSegment', () => {
  it('skips the front matter of a file by its text alone', () => {
    const segment = textSegment(fakeSource(`${FRONT_MATTER}==x==`));
    expect(segment.offset).toBe(FRONT_MATTER.length);
    expect(segment.analysis.highlights).toHaveLength(1);
  });

  it('follows what the host rendered when it has a state', () => {
    const text = `${FRONT_MATTER}==x==`;
    const host = renderedHost('<p>x</p>');
    const hosts = new RenderedHosts(() => undefined);
    hosts.record(host, text, null);
    const segment = textSegment(hostedSource(text, host), hosts);
    expect(segment.offset).toBe(0);
  });

  it('never skips front matter in a notebook cell', () => {
    const segment = textSegment(fakeSource(`${FRONT_MATTER}==x==`, 0, true));
    expect(segment.offset).toBe(0);
  });
});

function notebookSelection(withMiddleHost: boolean) {
  const hosts = new RenderedHosts(() => undefined);
  const elements = ['one', 'two', 'three'].map(text =>
    renderedHost(`<p>${text}</p>`)
  );
  const sources = elements.map((element, i) => {
    const host = i === 1 && !withMiddleHost ? null : element;
    return hostedSource(['one', 'two', 'three'][i], host, i, true);
  });
  const adapter = fakeAdapter(sources, { isNotebook: true });
  const shown = withMiddleHost ? elements : [elements[0], elements[2]];
  shown.forEach(element => adapter.widget.node.appendChild(element));
  document.body.appendChild(adapter.widget.node);
  sources.forEach((source, i) => {
    const host = source.host();
    if (host) {
      hosts.record(host, ['one', 'two', 'three'][i], null);
    }
  });
  const selection = window.getSelection();
  const range = document.createRange();
  range.setStart(elements[0].firstChild?.firstChild ?? elements[0], 0);
  range.setEnd(elements[2].firstChild?.firstChild ?? elements[2], 5);
  selection?.removeAllRanges();
  selection?.addRange(range);
  return { adapter, hosts, selection };
}

describe('capture across cells', () => {
  it('maps every rendered cell the selection covers', () => {
    const { adapter, hosts, selection } = notebookSelection(true);
    const found = capture(adapter, hosts, selection, null);
    expect(found?.failure).toBeNull();
    expect(found?.segments.map(s => s.source.index)).toEqual([0, 1, 2]);
  });

  it('refuses a selection that spans an unrendered cell', () => {
    const { adapter, hosts, selection } = notebookSelection(false);
    const found = capture(adapter, hosts, selection, null);
    expect(found?.failure).toBe('not-rendered');
    expect(found?.segments).toEqual([]);
  });
});
