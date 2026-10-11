/* eslint-disable jupyter/require-disposable-ownership -- each refocus disposes itself or is disposed in its test */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyze } from '../../core';
import { REFOCUS_WINDOW_MS } from '../constants';
import { MarkRefocus } from '../mark-refocus';
import { findMark } from '../marks';
import { isProgrammaticFocus } from '../ui';
import { RenderedHosts } from '../hosts';
import { fakeAdapter, fakeSource } from './fakes';

const SOURCE = '==a==';

function setup() {
  const host = document.createElement('div');
  host.className = 'jp-RenderedMarkdown';
  host.innerHTML = '<p><mark class="jp-hl" tabindex="0">a</mark></p>';
  document.body.append(host);
  const hosts = new RenderedHosts(() => undefined);
  const source = fakeSource(SOURCE);
  const hosted = { ...source, text: () => source.value, host: () => host };
  const adapter = fakeAdapter([hosted]);
  const render = (): void => hosts.record(host, SOURCE, analyze(SOURCE));
  return { host, hosts, adapter, render, source };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('findMark', () => {
  it('finds the mark only while the render matches the text', () => {
    const { host, hosts, adapter, render, source } = setup();
    render();
    const address = { sourceIndex: 0, index: 0 };
    expect(findMark(adapter, hosts, address)).toBe(host.querySelector('mark'));
    source.value = '==a== edited';
    expect(findMark(adapter, hosts, address)).toBeNull();
  });
});

describe('MarkRefocus', () => {
  it('focuses the first address that exists after the next render', () => {
    const { host, hosts, adapter, render } = setup();
    const addresses = [
      { sourceIndex: 0, index: 3 },
      { sourceIndex: 0, index: 0 }
    ];
    const refocus = new MarkRefocus(adapter, hosts, addresses);
    render();
    expect(document.activeElement).toBe(host.querySelector('mark'));
    expect(refocus.isDisposed).toBe(true);
  });

  it('refocuses quietly so no preview starts', () => {
    const { host, hosts, adapter, render } = setup();
    const seen: boolean[] = [];
    host.addEventListener('focusin', () => seen.push(isProgrammaticFocus()));
    const refocus = new MarkRefocus(adapter, hosts, [
      { sourceIndex: 0, index: 0 }
    ]);
    render();
    expect(seen).toEqual([true]);
    refocus.dispose();
  });

  it('leaves focus alone when the user moved it elsewhere', () => {
    const { hosts, adapter, render } = setup();
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    const refocus = new MarkRefocus(adapter, hosts, [
      { sourceIndex: 0, index: 0 }
    ]);
    render();
    expect(document.activeElement).toBe(input);
    refocus.dispose();
  });

  it('gives up after the refocus window', () => {
    vi.useFakeTimers();
    const { hosts, adapter } = setup();
    const refocus = new MarkRefocus(adapter, hosts, []);
    vi.advanceTimersByTime(REFOCUS_WINDOW_MS);
    expect(refocus.isDisposed).toBe(true);
  });
});
