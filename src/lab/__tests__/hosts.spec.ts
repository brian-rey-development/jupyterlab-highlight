import { describe, expect, it } from 'vitest';
import { analyze } from '../../core';
import { AnalysisCache } from '../analysis';
import { RenderedHosts } from '../hosts';

function hostWith(html: string): HTMLElement {
  const host = document.createElement('div');
  host.className = 'jp-RenderedMarkdown';
  host.innerHTML = html;
  return host;
}

describe('RenderedHosts', () => {
  it('trusts marks whose text differs only in whitespace', () => {
    const hosts = new RenderedHosts(() => undefined);
    const source = '==first  second==';
    const host = hostWith('<mark class="jp-hl">first<br>second</mark>');
    hosts.record(host, source, analyze(source));
    expect(hosts.get(host)?.marks).toHaveLength(1);
  });

  it('trusts a mark rendered across a hard break without a space', () => {
    const hosts = new RenderedHosts(() => undefined);
    const source = '==first\\\nsecond==';
    const host = hostWith('<mark class="jp-hl">first<br>\nsecond</mark>');
    hosts.record(host, source, analyze(source));
    expect(hosts.get(host)?.marks).toHaveLength(1);
  });

  it('rejects forged marks with other text', () => {
    const hosts = new RenderedHosts(() => undefined);
    const source = '==real==';
    const host = hostWith('<mark class="jp-hl">fake</mark>');
    hosts.record(host, source, analyze(source));
    expect(hosts.get(host)?.marks).toEqual([]);
  });

  it('analyzes through the cache it was given', () => {
    const analyses = new AnalysisCache();
    const hosts = new RenderedHosts(() => undefined, analyses);
    const host = hostWith('');
    hosts.record(host, '==x==', null);
    expect(hosts.analyses).toBe(analyses);
    expect(hosts.get(host)?.analysis()).toBe(analyses.get('==x=='));
    expect(analyses.size).toBe(1);
  });

  it('does not share analyses between instances', () => {
    const a = new RenderedHosts(() => undefined);
    const b = new RenderedHosts(() => undefined);
    expect(a.analyses).not.toBe(b.analyses);
  });
});
