import {
  IRenderMimeRegistry,
  MimeModel,
  RenderedMarkdown
} from '@jupyterlab/rendermime';
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import { DisposableDelegate, IDisposable } from '@lumino/disposable';
import { IAnalysis, mayContainSyntax, renderSource } from '../core';
import { tryAnalysisFor } from './analysis';
import { EXTENSION_ID, MARKDOWN_MIME } from './constants';
import type { RenderedHosts } from './hosts';

export type { Decorator, IRenderedState, RenderedHosts } from './hosts';

const MAX_REPORTED_FAILURES = 16;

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

function report(lifetime: ILifetime, source: string, error: unknown): void {
  if (lifetime.failed.has(source)) {
    return;
  }
  if (lifetime.failed.size >= MAX_REPORTED_FAILURES) {
    lifetime.failed.clear();
  }
  lifetime.failed.add(source);
  console.error(`${EXTENSION_ID}: highlights disabled for a source.`, error);
}

function transformed(
  model: IRenderMime.IMimeModel,
  mimeType: string,
  source: string,
  analysis: IAnalysis | null
): IRenderMime.IMimeModel {
  const next = analysis ? renderSource(analysis) : source;
  return next === source ? model : withSource(model, mimeType, next);
}

function prepare(
  model: IRenderMime.IMimeModel,
  mimeType: string,
  lifetime: ILifetime
): IPrepared {
  const source = String(model.data[mimeType] ?? '');
  try {
    const analysis = mayContainSyntax(source) ? tryAnalysisFor(source) : null;
    return {
      source,
      analysis,
      model: transformed(model, mimeType, source, analysis)
    };
  } catch (error) {
    report(lifetime, source, error);
    return { source, analysis: null, model };
  }
}

export type IMarkdownFactories = Pick<
  IRenderMimeRegistry,
  'getFactory' | 'getRank' | 'addFactory' | 'removeMimeType'
>;

interface ILifetime {
  active: boolean;
  readonly failed: Set<string>;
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
    const {
      source,
      analysis,
      model: next
    } = prepare(model, this.mimeType, this._lifetime);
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
  const lifetime: ILifetime = { active: true, failed: new Set() };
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
