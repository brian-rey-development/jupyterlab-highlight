import { describe, expect, it } from 'vitest';
import { analyze } from '../../core';
import { alignSelection, mapSelection } from '../selection-map';

function mount(markup: string): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = markup;
  document.body.replaceChildren(host);
  return host;
}

function selecting(node: Node, start: number, end: number): Range {
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  return range;
}

function textOf(host: HTMLElement): Text {
  const node = host.querySelector('p')?.firstChild;
  if (!(node instanceof Text)) {
    throw new Error('expected a text node');
  }
  return node;
}

describe('alignSelection', () => {
  it('maps a selected word onto the visible text', () => {
    const host = mount('<p>alpha beta</p>');
    const range = selecting(textOf(host), 6, 10);
    const mapped = alignSelection(host, range, analyze('alpha beta'));
    expect(mapped).toEqual({ start: 6, end: 10 });
  });

  it('is null when the range covers no token of the host', () => {
    const outer = mount('<div><p>alpha</p></div><div><p>beta</p></div>');
    const [host, other] = Array.from(outer.querySelectorAll('div'));
    const range = selecting(textOf(other), 0, 4);
    expect(alignSelection(host, range, analyze('alpha'))).toBeNull();
  });

  it('is unmapped when the host text does not match the analysis', () => {
    const host = mount('<p>generated text</p>');
    const range = selecting(textOf(host), 0, 9);
    const mapped = alignSelection(host, range, analyze('something else'));
    expect(mapped).toBe('unmapped');
  });

  it('reports a whitespace only selection as blank', () => {
    const host = mount('<p>alpha beta</p>');
    const range = selecting(textOf(host), 5, 6);
    expect(alignSelection(host, range, analyze('alpha beta'))).toBe('blank');
  });
});

describe('mapSelection', () => {
  it('turns blank into null and keeps ranges', () => {
    const host = mount('<p>alpha beta</p>');
    const analysis = analyze('alpha beta');
    const blank = selecting(textOf(host), 5, 6);
    const word = selecting(textOf(host), 0, 5);
    expect(mapSelection(host, blank, analysis)).toBeNull();
    expect(mapSelection(host, word, analysis)).toEqual({ start: 0, end: 5 });
  });
});
