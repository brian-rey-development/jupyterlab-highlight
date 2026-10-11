import { describe, expect, it } from 'vitest';
import { MAX_ANALYZE_LENGTH } from '../../core';
import { RenderedHosts } from '../hosts';
import { capture, ICapture, noteTarget } from '../selection';
import { segmentOrNull, textSegment } from '../segments';
import type { IMarkdownSource } from '../sources';
import { fakeAdapter, fakeSource } from './fakes';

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

function noHosts(): RenderedHosts {
  return new RenderedHosts(() => undefined);
}

describe('textSegment', () => {
  it('skips the front matter of an unrendered file', () => {
    const source = fakeSource(`${FRONT_MATTER}==x==`);
    const segment = textSegment(source, noHosts());
    expect(segment.offset).toBe(FRONT_MATTER.length);
    expect(segment.analysis.highlights).toHaveLength(1);
  });

  it('follows what the host rendered when it has a state', () => {
    const text = `${FRONT_MATTER}==x==`;
    const host = renderedHost('<p>x</p>');
    const hosts = noHosts();
    hosts.record(host, text, null);
    const segment = textSegment(hostedSource(text, host), hosts);
    expect(segment.offset).toBe(0);
  });

  it('keeps the front matter offset when the host rendered without it', () => {
    const text = `${FRONT_MATTER}==x==`;
    const host = renderedHost('<p>x</p>');
    const hosts = noHosts();
    hosts.record(host, '==x==', null);
    const segment = textSegment(hostedSource(text, host), hosts);
    expect(segment.offset).toBe(FRONT_MATTER.length);
  });

  it('never skips front matter in a notebook cell', () => {
    const source = fakeSource(`${FRONT_MATTER}==x==`, 0, true);
    expect(textSegment(source, noHosts()).offset).toBe(0);
  });
});

describe('segmentOrNull', () => {
  it('is null for a source above the analysis cap', () => {
    const source = fakeSource('a'.repeat(MAX_ANALYZE_LENGTH + 1));
    expect(segmentOrNull(source, noHosts())).toBeNull();
    expect(textSegment(source, noHosts()).analysis.highlights).toEqual([]);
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

describe('noteTarget', () => {
  const text =
    '==a==[^hl-1] ==b==[^hl-2] ==c==\n\n[^hl-1]: one\n\n[^hl-2]: two\n';

  function touching(...groups: number[][]): ICapture {
    const sources = groups.map((_, i) => fakeSource(text, i, true));
    const segments = sources.map((source, i) => ({
      ...textSegment(source, noHosts()),
      touched: groups[i]
    }));
    const adapter = fakeAdapter(sources);
    return { adapter, segments, text: '', failure: null };
  }

  it('edits a single touched highlight, with or without a note', () => {
    expect(noteTarget(touching([0]))).toBe('edit-mark');
    expect(noteTarget(touching([2]))).toBe('edit-mark');
  });

  it('conflicts when several touched highlights have notes', () => {
    expect(noteTarget(touching([0, 1]))).toBe('conflict');
    expect(noteTarget(touching([0], [1]))).toBe('conflict');
  });

  it('starts a new note otherwise', () => {
    expect(noteTarget(touching([]))).toBe('new');
    expect(noteTarget(touching([0, 2]))).toBe('new');
    expect(noteTarget(touching([0], [2]))).toBe('new');
  });
});
