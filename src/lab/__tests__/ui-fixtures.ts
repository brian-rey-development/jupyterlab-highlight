import { analyze } from '../../core';
import { RenderedHosts, Decorator } from '../hosts';
import { fakeAdapter, fakeSource, IFakeSource } from './fakes';

if (!('getClientRects' in Range.prototype)) {
  Reflect.set(Range.prototype, 'getClientRects', () => []);
}

export interface IRenderedDoc {
  readonly host: HTMLElement;
  readonly source: IFakeSource;
  readonly adapter: ReturnType<typeof fakeAdapter>;
  readonly hosts: RenderedHosts;
  render(html?: string): void;
  marks(): HTMLElement[];
}

export const NOTED = '==a==[^hl-1] plain\n\n[^hl-1]: first\n';
export const NOTED_HTML =
  '<p><mark class="jp-hl jp-hl-default jp-hl-has-note" tabindex="0">a</mark> plain</p>';

/** A cell like source whose rendered host sits inside the adapter widget. */
export function renderedDoc(
  text: string,
  html: string,
  decorate: Decorator = () => undefined
): IRenderedDoc {
  const host = document.createElement('div');
  host.className = 'jp-RenderedMarkdown';
  host.innerHTML = html;
  const source = fakeSource(text, 0, true);
  source.host = () => host;
  const adapter = fakeAdapter([source]);
  adapter.sourceOfNode = () => source;
  adapter.widget.node.append(host);
  document.body.append(adapter.widget.node);
  const hosts = new RenderedHosts(decorate);
  const render = (next?: string): void => {
    if (next !== undefined) {
      host.innerHTML = next;
    }
    hosts.record(host, source.value, analyze(source.value));
  };
  render();
  const marks = (): HTMLElement[] =>
    Array.from(host.querySelectorAll<HTMLElement>('mark'));
  return { host, source, adapter, hosts, render, marks };
}

export function press(target: Element, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init
  });
  target.dispatchEvent(event);
  return event;
}
