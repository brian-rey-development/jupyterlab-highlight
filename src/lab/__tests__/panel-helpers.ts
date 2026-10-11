import { act, createElement } from 'react';
import { vi } from 'vitest';
import { PanelModel } from '../panel-model';
import { PanelView } from '../panel-view';
import { byName, IMounted, mount } from './react-harness';
import { IPanelFixture } from './panel-fixtures';

export interface IPanelHarness {
  readonly mounted: IMounted;
  readonly model: PanelModel;
  readonly onRemoved: ReturnType<typeof vi.fn>;
  refresh(next?: IPanelFixture): Promise<void>;
}

export async function mountPanel(fx: IPanelFixture): Promise<IPanelHarness> {
  const mounted = mount();
  const model = new PanelModel(fx.hosts);
  const onRemoved = vi.fn();
  const refresh = (next: IPanelFixture = fx): Promise<void> => {
    const data = model.read(next.adapter, 'yellow');
    return mounted.render(
      createElement(PanelView, {
        deps: next.deps,
        data,
        failed: false,
        onRemoved
      })
    );
  };
  await refresh();
  return { mounted, model, onRemoved, refresh };
}

export function items(panel: IPanelHarness): HTMLElement[] {
  return Array.from(
    panel.mounted.container.querySelectorAll<HTMLElement>(
      '.jp-hl-Panel-list > li'
    )
  );
}

export function field(panel: IPanelHarness): HTMLTextAreaElement | null {
  return panel.mounted.container.querySelector('textarea');
}

export function button(
  scope: ParentNode,
  name: string | RegExp
): HTMLButtonElement {
  const found = byName<HTMLButtonElement>(scope, 'button', name);
  if (!found) {
    throw new Error(`no button named ${String(name)}`);
  }
  return found;
}

export async function typeInto(
  element: HTMLTextAreaElement,
  value: string
): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    'value'
  )?.set;
  await act(async () => {
    setter?.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

export async function pressKey(
  target: Element,
  init: KeyboardEventInit
): Promise<void> {
  await act(async () => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
    );
  });
}

export function alerts(panel: IPanelHarness): string[] {
  return Array.from(panel.mounted.container.querySelectorAll('[role="alert"]'))
    .map(el => el.textContent ?? '')
    .filter(text => text !== '');
}
