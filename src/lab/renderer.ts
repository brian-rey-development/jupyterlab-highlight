import {
  IRenderMimeRegistry,
  MimeModel,
  RenderedMarkdown
} from '@jupyterlab/rendermime';
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import { DisposableDelegate, IDisposable } from '@lumino/disposable';
import { ISignal, Signal } from '@lumino/signaling';
import {
  IAnalysis,
  IHighlight,
  mayContainSyntax,
  overlaps,
  renderSource,
  tryAnalyze,
  wholeRange
} from '../core';
import { analysisOrEmpty } from './analysis';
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

const WHITESPACE = /\s+/g;

function lazyAnalysis(
  source: string,
  known: IAnalysis | null
): () => IAnalysis {
  let cached = known;
  return () => {
    cached = cached ?? analysisOrEmpty(source);
    return cached;
  };
}

function collapsed(text: string | null): string {
  return (text ?? '').replace(WHITESPACE, ' ').trim();
}

function ownMarks(host: HTMLElement): HTMLElement[] {
  const all = Array.from(
    host.querySelectorAll<HTMLElement>(`mark.${Classes.mark}`)
  );
  return all.filter(mark => mark.closest(`.${Classes.rendered}`) === host);
}

function matchesHighlight(
  analysis: IAnalysis,
  highlight: IHighlight,
  mark: HTMLElement
): boolean {
  const holdsMath = analysis.math.some(m => overlaps(m, wholeRange(highlight)));
  return holdsMath || collapsed(mark.textContent) === highlight.text;
}

/**
 * Marks that really come from `analysis`. Shared content can carry forged
 * `<mark class="jp-hl">` elements, which would shift every index, so any
 * mismatch makes the whole host non interactive.
 */
function verifiedMarks(
  host: HTMLElement,
  analysis: IAnalysis | null
): HTMLElement[] {
  const marks = ownMarks(host);
  const { highlights } = analysis ?? { highlights: [] };
  const genuine =
    analysis !== null &&
    marks.length === highlights.length &&
    marks.every((mark, i) => matchesHighlight(analysis, highlights[i], mark));
  return genuine ? marks : [];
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
      marks: verifiedMarks(host, analysis),
      analysis: lazyAnalysis(source, analysis)
    };
    this._states.set(host, state);
    if (state.marks.length > 0) {
      this._decorate(host, state);
    }
    this._rendered.emit(host);
  }
}

interface IPrepared {
  readonly source: string;
  readonly analysis: IAnalysis | null;
  readonly model: IRenderMime.IMimeModel;
}

function withSource(
  model: IRenderMime.IMimeModel,
  mimeType: string,
  source: string
): IRenderMime.IMimeModel {
  return new MimeModel({
    data: { ...model.data, [mimeType]: source },
    metadata: model.metadata,
    trusted: model.trusted
  });
}

function prepare(model: IRenderMime.IMimeModel, mimeType: string): IPrepared {
  const source = String(model.data[mimeType] ?? '');
  const analysis = mayContainSyntax(source) ? tryAnalyze(source) : null;
  try {
    const transformed = analysis ? renderSource(analysis) : source;
    return transformed === source
      ? { source, analysis, model }
      : { source, analysis, model: withSource(model, mimeType, transformed) };
  } catch {
    return { source, analysis: null, model };
  }
}

export type IMarkdownFactories = Pick<
  IRenderMimeRegistry,
  'getFactory' | 'getRank' | 'addFactory' | 'removeMimeType'
>;

/** Shared by every renderer one install created, flipped on dispose. */
interface ILifetime {
  active: boolean;
}

/**
 * Markdown renderer that rewrites highlight syntax into `<mark>` tags and
 * then delegates to the stock JupyterLab pipeline, so parsing, math,
 * sanitizing and link handling are exactly those of JupyterLab.
 */
class HighlightedMarkdown extends RenderedMarkdown {
  constructor(
    options: IRenderMime.IRendererOptions,
    private readonly _hosts: RenderedHosts,
    private readonly _lifetime: ILifetime
  ) {
    super(options);
  }

  async render(model: IRenderMime.IMimeModel): Promise<void> {
    if (!this._lifetime.active) {
      return super.render(model);
    }
    const { source, analysis, model: next } = prepare(model, this.mimeType);
    await super.render(next);
    this._hosts.record(this.node, source, analysis);
  }
}

/**
 * Swap the `text/markdown` factory for one producing highlight aware
 * renderers. Disposing restores the previous factory and rank, but only
 * while ours is still the registered one.
 *
 * A previous factory from another extension is replaced, not wrapped,
 * because a renderer is a widget and two cannot share one node.
 */
export function installRenderer(
  rendermime: IMarkdownFactories,
  hosts: RenderedHosts
): IDisposable {
  const previous = rendermime.getFactory(MARKDOWN_MIME);
  const rank = rendermime.getRank(MARKDOWN_MIME);
  const lifetime: ILifetime = { active: true };
  const factory: IRenderMime.IRendererFactory = {
    safe: true,
    mimeTypes: [MARKDOWN_MIME],
    defaultRank: previous?.defaultRank,
    createRenderer: options => new HighlightedMarkdown(options, hosts, lifetime)
  };
  rendermime.addFactory(factory, rank);
  return new DisposableDelegate(() => {
    lifetime.active = false;
    restore(rendermime, factory, previous, rank);
  });
}

function restore(
  rendermime: IMarkdownFactories,
  ours: IRenderMime.IRendererFactory,
  previous: IRenderMime.IRendererFactory | undefined,
  rank: number | undefined
): void {
  if (rendermime.getFactory(MARKDOWN_MIME) !== ours) {
    return;
  }
  if (previous) {
    rendermime.addFactory(previous, rank);
    return;
  }
  rendermime.removeMimeType(MARKDOWN_MIME);
}
