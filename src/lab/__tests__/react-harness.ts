import { nullTranslator } from '@jupyterlab/translation';
import { act, ReactElement } from 'react';
import { createRoot, Root } from 'react-dom/client';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

export const trans = nullTranslator.load('jupyterlab_highlight');

export interface IMounted {
  readonly container: HTMLElement;
  render(element: ReactElement): Promise<void>;
  unmount(): Promise<void>;
}

const roots: Root[] = [];

export function mount(): IMounted {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  return {
    container,
    render: element => act(async () => root.render(element)),
    unmount: () => act(async () => root.unmount())
  };
}

export async function unmountAll(): Promise<void> {
  await act(async () => roots.splice(0).forEach(root => root.unmount()));
  document.body.innerHTML = '';
}

export function settle(): Promise<void> {
  return act(async () => undefined);
}

export async function click(element: Element | null): Promise<void> {
  if (!element) {
    throw new Error('expected an element to click');
  }
  await act(async () => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

export function byName<T extends HTMLElement = HTMLElement>(
  root: ParentNode,
  selector: string,
  name: string | RegExp
): T | null {
  const matches = Array.from(root.querySelectorAll<T>(selector));
  return (
    matches.find(el => {
      const label = el.getAttribute('aria-label') ?? el.textContent ?? '';
      return typeof name === 'string' ? label === name : name.test(label);
    }) ?? null
  );
}
