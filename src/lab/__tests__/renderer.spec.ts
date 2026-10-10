// @vitest-environment jsdom
import './polyfill';
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import { describe, expect, it, vi } from 'vitest';
import { analyze } from '../../core';
import { Classes, MARKDOWN_MIME } from '../constants';
import { RenderedHosts } from '../hosts';
import { installRenderer } from '../renderer';

const state = vi.hoisted(() => ({ failModel: false }));

vi.mock('@jupyterlab/rendermime', () => ({
  MimeModel: class {
    constructor(
      readonly options: {
        data: Record<string, string>;
        metadata?: object;
        trusted?: boolean;
      }
    ) {
      if (state.failModel) {
        throw new Error('boom');
      }
    }
    get data() {
      return this.options.data;
    }
    get metadata() {
      return this.options.metadata ?? {};
    }
    get trusted() {
      return this.options.trusted ?? false;
    }
  },
  RenderedMarkdown: class {
    readonly node = document.createElement('div');
    readonly mimeType = 'text/markdown';
    renderModel(model: IRenderMime.IMimeModel): Promise<void> {
      return this.render(model);
    }
    async render(model: IRenderMime.IMimeModel): Promise<void> {
      this.node.className = 'jp-RenderedMarkdown';
      this.node.innerHTML = String(model.data['text/markdown']);
    }
  }
}));

function markup(...texts: string[]): HTMLElement {
  const host = document.createElement('div');
  host.className = Classes.rendered;
  host.innerHTML = texts
    .map(text => `<mark class="${Classes.mark}">${text}</mark>`)
    .join(' ');
  return host;
}

function recorded(host: HTMLElement, source: string) {
  const hosts = new RenderedHosts(() => undefined);
  hosts.record(host, source, analyze(source));
  return hosts.get(host);
}

describe('RenderedHosts.record', () => {
  it('keeps marks that match the analysis', () => {
    const host = markup('one', 'two');
    expect(recorded(host, '==one== ==two==')?.marks).toHaveLength(2);
  });

  it('collapses whitespace when matching text', () => {
    const host = markup('one   two');
    expect(recorded(host, '==one two==')?.marks).toHaveLength(1);
  });

  it('drops every mark when one was forged', () => {
    const host = markup('forged', 'one');
    expect(recorded(host, '==one==')?.marks).toEqual([]);
  });

  it('drops marks whose text differs from the highlight', () => {
    const host = markup('other');
    expect(recorded(host, '==one==')?.marks).toEqual([]);
  });

  it('treats marks as forged when the source has no highlight syntax', () => {
    const host = markup('forged');
    const hosts = new RenderedHosts(() => undefined);
    hosts.record(host, 'plain text', null);
    expect(hosts.get(host)?.marks).toEqual([]);
  });

  it('only decorates verified marks', () => {
    const decorate = vi.fn();
    const hosts = new RenderedHosts(decorate);
    hosts.record(markup('forged'), '==one==', analyze('==one=='));
    expect(decorate).not.toHaveBeenCalled();
  });
});

function factoryFor(mimeTypes: string[]): IRenderMime.IRendererFactory {
  return {
    safe: true,
    mimeTypes,
    defaultRank: 50,
    createRenderer: () => {
      throw new Error('not used');
    }
  };
}

class FakeRegistry {
  factory: IRenderMime.IRendererFactory | undefined;
  rank: number | undefined = 40;
  getFactory = () => this.factory;
  getRank = () => this.rank;
  addFactory = (factory: IRenderMime.IRendererFactory, rank?: number) => {
    this.factory = factory;
    this.rank = rank;
  };
  removeMimeType = () => {
    this.factory = undefined;
  };
}

const RENDERER_OPTIONS: IRenderMime.IRendererOptions = {
  mimeType: MARKDOWN_MIME,
  sanitizer: { sanitize: html => html },
  resolver: null,
  linkHandler: null,
  latexTypesetter: null
};

describe('installRenderer', () => {
  it('restores the previous factory and rank on dispose', () => {
    const registry = new FakeRegistry();
    const previous = factoryFor([MARKDOWN_MIME]);
    registry.factory = previous;
    const install = installRenderer(
      registry,
      new RenderedHosts(() => undefined)
    );
    expect(registry.factory).not.toBe(previous);
    install.dispose();
    expect(registry.factory).toBe(previous);
    expect(registry.rank).toBe(40);
  });

  it('removes the mime type when there was no previous factory', () => {
    const registry = new FakeRegistry();
    const install = installRenderer(
      registry,
      new RenderedHosts(() => undefined)
    );
    install.dispose();
    expect(registry.factory).toBeUndefined();
  });

  it('leaves a factory installed by someone else alone', () => {
    const registry = new FakeRegistry();
    const install = installRenderer(
      registry,
      new RenderedHosts(() => undefined)
    );
    const theirs = factoryFor([MARKDOWN_MIME]);
    registry.addFactory(theirs, 10);
    install.dispose();
    expect(registry.factory).toBe(theirs);
    expect(registry.rank).toBe(10);
  });

  it('records renders while installed and passes late ones through', async () => {
    const registry = new FakeRegistry();
    const hosts = new RenderedHosts(() => undefined);
    const install = installRenderer(registry, hosts);
    const ours = registry.factory;
    const renderer = ours?.createRenderer(RENDERER_OPTIONS);
    const model = {
      data: { [MARKDOWN_MIME]: '==one==' },
      metadata: {},
      trusted: true,
      setData: () => undefined
    };
    if (!renderer) {
      throw new Error('no renderer');
    }
    await renderer.renderModel(model);
    const node = rendererNode(renderer);
    expect(node.innerHTML).toContain('<mark');
    expect(hosts.get(node)?.source).toBe('==one==');
    install.dispose();
    await renderer.renderModel(model);
    expect(node.innerHTML).toBe('==one==');
  });
});

describe('installRenderer failures', () => {
  it('logs once per failing source and renders it unchanged', async () => {
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    state.failModel = true;
    const registry = new FakeRegistry();
    const hosts = new RenderedHosts(() => undefined);
    installRenderer(registry, hosts);
    const renderer = registry.factory?.createRenderer(RENDERER_OPTIONS);
    const model = {
      data: { [MARKDOWN_MIME]: '==one==' },
      metadata: {},
      trusted: true,
      setData: () => undefined
    };
    if (!renderer) {
      throw new Error('no renderer');
    }
    await renderer.renderModel(model);
    await renderer.renderModel(model);
    state.failModel = false;
    expect(error).toHaveBeenCalledTimes(1);
    expect(rendererNode(renderer).innerHTML).toBe('==one==');
    expect(hosts.get(rendererNode(renderer))?.marks).toEqual([]);
    error.mockRestore();
  });
});

function rendererNode(renderer: IRenderMime.IRenderer): HTMLElement {
  if (!('node' in renderer) || !(renderer.node instanceof HTMLElement)) {
    throw new Error('renderer has no node');
  }
  return renderer.node;
}
