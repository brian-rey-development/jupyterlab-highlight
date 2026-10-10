import {
  IRenderMimeRegistry,
  MimeModel,
  RenderedMarkdown
} from '@jupyterlab/rendermime';
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import { DisposableDelegate, IDisposable } from '@lumino/disposable';
import { ISignal, Signal } from '@lumino/signaling';
import { analyze, IAnalysis, mayContainSyntax, renderSource } from '../core';
import { Classes, MARKDOWN_MIME } from './constants';

/** What a rendered markdown host shows, kept so selections can be mapped. */
export interface IRenderedState {
  /** Markdown the host was rendered from, before the highlight transform. */
  readonly source: string;
  /** `<mark>` elements in document order, one per highlight. */
  readonly marks: readonly HTMLElement[];
  /** Analysis of `source`, computed on first use. */
  analysis(): IAnalysis;
}

export type Decorator = (host: HTMLElement, state: IRenderedState) => void;

function lazyAnalysis(
  source: string,
  known: IAnalysis | null
): () => IAnalysis {
  let cached = known;
  return () => {
    cached = cached ?? analyze(source);
    return cached;
  };
}

function ownMarks(host: HTMLElement): HTMLElement[] {
  const all = Array.from(
    host.querySelectorAll<HTMLElement>(`mark.${Classes.mark}`)
  );
  return all.filter(mark => mark.closest(`.${Classes.rendered}`) === host);
}

/** Per host render state, owned by one extension instance. */
export class RenderedHosts {
  private readonly _states = new WeakMap<HTMLElement, IRenderedState>();
  private readonly _rendered = new Signal<this, HTMLElement>(this);

  constructor(private readonly _decorate: Decorator) {}

  get rendered(): ISignal<this, HTMLElement> {
    return this._rendered;
  }

  get(host: HTMLElement): IRenderedState | undefined {
    return this._states.get(host);
  }

  record(host: HTMLElement, source: string, analysis: IAnalysis | null): void {
    const state = {
      source,
      marks: ownMarks(host),
      analysis: lazyAnalysis(source, analysis)
    };
    this._states.set(host, state);
    if (state.marks.length > 0) {
      this._decorate(host, state);
    }
    this._rendered.emit(host);
  }
}

/**
 * Markdown renderer that rewrites highlight syntax into `<mark>` tags and
 * then delegates to the stock JupyterLab pipeline, so parsing, math,
 * sanitizing and link handling are exactly those of JupyterLab.
 */
class HighlightedMarkdown extends RenderedMarkdown {
  constructor(
    options: IRenderMime.IRendererOptions,
    private readonly _hosts: RenderedHosts
  ) {
    super(options);
  }

  async render(model: IRenderMime.IMimeModel): Promise<void> {
    const source = String(model.data[this.mimeType] ?? '');
    const analysis = mayContainSyntax(source) ? analyze(source) : null;
    const transformed = analysis ? renderSource(analysis) : source;
    const next =
      transformed === source
        ? model
        : new MimeModel({
            data: { ...model.data, [this.mimeType]: transformed },
            metadata: model.metadata,
            trusted: model.trusted
          });
    await super.render(next);
    this._hosts.record(this.node, source, analysis);
  }
}

/**
 * Swap the `text/markdown` factory for one producing highlight aware
 * renderers. Disposing restores the previous factory and rank.
 */
export function installRenderer(
  rendermime: IRenderMimeRegistry,
  hosts: RenderedHosts
): IDisposable {
  const previous = rendermime.getFactory(MARKDOWN_MIME);
  const rank = rendermime.getRank(MARKDOWN_MIME);
  rendermime.addFactory(
    {
      safe: true,
      mimeTypes: [MARKDOWN_MIME],
      defaultRank: previous?.defaultRank,
      createRenderer: options => new HighlightedMarkdown(options, hosts)
    },
    rank
  );
  return new DisposableDelegate(() => {
    if (previous) {
      rendermime.addFactory(previous, rank);
    }
  });
}
