import { IRenderMimeRegistry, MimeModel } from '@jupyterlab/rendermime';
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import { Widget } from '@lumino/widgets';
import { MARKDOWN_MIME } from './constants';
import type { RenderedHosts } from './hosts';
import { noteOf } from './listing';
import { markTarget } from './marks';
import type { IDocumentAdapter } from './sources';

export type WidgetRenderer = IRenderMime.IRenderer & Widget;

function isWidgetRenderer(
  renderer: IRenderMime.IRenderer
): renderer is WidgetRenderer {
  return renderer instanceof Widget;
}

/** The caller owns the renderer and disposes it unless it is placed. */
export function newRenderer(
  rendermime: Pick<IRenderMimeRegistry, 'createRenderer'>
): WidgetRenderer | null {
  // eslint-disable-next-line jupyter/require-disposable-transfer
  const renderer = rendermime.createRenderer(MARKDOWN_MIME);
  return isWidgetRenderer(renderer) ? renderer : null;
}

export function renderNote(
  renderer: IRenderMime.IRenderer,
  note: string
): Promise<void> {
  const model = new MimeModel({
    data: { [MARKDOWN_MIME]: note },
    trusted: false
  });
  return renderer.renderModel(model);
}

export function noteFor(
  adapter: IDocumentAdapter,
  hosts: RenderedHosts,
  mark: HTMLElement
): string {
  const target = markTarget(adapter, hosts, mark);
  const state = target && hosts.get(target.host);
  return target && state ? noteOf(state.analysis(), target.index).trim() : '';
}
