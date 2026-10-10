import { Widget } from '@lumino/widgets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOOLTIP_GRACE_MS } from '../constants';
import { floatingLayer } from '../floating-layer';
import { DEFAULT_SETTINGS } from '../settings';
import { NoteTooltip } from '../tooltip';
import { NOTED, NOTED_HTML, press, renderedDoc } from './ui-fixtures';

vi.mock('@jupyterlab/rendermime', () => ({
  MimeModel: class {
    constructor(readonly options: unknown) {}
  }
}));

const DELAY_MS = 10;
const RENDERED_TEXT = 'rendered note';
const settings = { ...DEFAULT_SETTINGS, tooltipDelay: DELAY_MS };
const tooltips: NoteTooltip[] = [];

class FakeRenderer extends Widget {
  readonly rendered: string[] = [];

  constructor(private readonly _render: () => Promise<void>) {
    super();
  }

  async renderModel(): Promise<void> {
    this.rendered.push('model');
    await this._render();
    this.node.textContent = RENDERED_TEXT;
  }
}

function setup(
  render: () => Promise<void> = () => Promise.resolve(),
  text = NOTED,
  html = NOTED_HTML
) {
  const doc = renderedDoc(text, html);
  const renderers: FakeRenderer[] = [];
  const createRenderer = vi.fn(() => {
    const renderer = new FakeRenderer(render);
    renderers.push(renderer);
    return renderer;
  });
  const tooltip = new NoteTooltip({
    rendermime: { createRenderer },
    hosts: doc.hosts,
    settings: () => settings
  });
  tooltips.push(tooltip);
  return { ...doc, tooltip, renderers, createRenderer };
}

function shown(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.jp-hl-Tooltip');
}

async function elapse(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  tooltips.splice(0).forEach(t => t.dispose());
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('NoteTooltip', () => {
  it('shows the rendered note after the delay and describes the mark', async () => {
    const doc = setup();
    const [mark] = doc.marks();
    doc.tooltip.show(doc.adapter, mark);
    expect(shown()).toBeNull();
    await elapse(DELAY_MS);
    expect(shown()?.textContent).toBe(RENDERED_TEXT);
    expect(mark.getAttribute('aria-describedby')).toBe('jp-hl-tooltip');
  });

  it('shows nothing for a mark whose note is empty', async () => {
    const doc = setup(
      undefined,
      '==a== plain',
      '<p><mark class="jp-hl jp-hl-has-note">a</mark> plain</p>'
    );
    doc.tooltip.show(doc.adapter, doc.marks()[0]);
    await elapse(DELAY_MS);
    expect(shown()).toBeNull();
    expect(doc.createRenderer).not.toHaveBeenCalled();
  });

  it('drops a render that finishes after the tooltip was hidden', async () => {
    let finish: () => void = () => undefined;
    const doc = setup(() => new Promise<void>(resolve => (finish = resolve)));
    doc.tooltip.show(doc.adapter, doc.marks()[0]);
    await elapse(DELAY_MS);
    doc.tooltip.hideNow();
    finish();
    await elapse(0);
    expect(shown()).toBeNull();
    expect(doc.renderers[0].isDisposed).toBe(true);
  });

  it('disposes the renderer with the tooltip', async () => {
    const doc = setup();
    doc.tooltip.show(doc.adapter, doc.marks()[0]);
    await elapse(DELAY_MS);
    doc.tooltip.hideNow();
    expect(shown()).toBeNull();
    expect(doc.renderers[0].isDisposed).toBe(true);
    expect(doc.marks()[0].hasAttribute('aria-describedby')).toBe(false);
  });

  it('logs a failing render once and cleans up', async () => {
    const logged = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const doc = setup(() => Promise.reject(new Error('boom')));
    const [mark] = doc.marks();
    for (let round = 0; round < 2; round += 1) {
      doc.tooltip.show(doc.adapter, mark);
      await elapse(DELAY_MS);
      doc.tooltip.hideNow();
    }
    expect(logged).toHaveBeenCalledTimes(1);
    expect(shown()).toBeNull();
    expect(doc.renderers.every(r => r.isDisposed)).toBe(true);
  });

  it('contains a renderer factory that throws', async () => {
    const logged = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const doc = setup();
    doc.createRenderer.mockImplementation(() => {
      throw new Error('no renderer');
    });
    doc.tooltip.show(doc.adapter, doc.marks()[0]);
    await elapse(DELAY_MS);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(shown()).toBeNull();
  });

  it('waits a grace period before hiding so the pointer can reach it', async () => {
    const doc = setup();
    doc.tooltip.show(doc.adapter, doc.marks()[0]);
    await elapse(DELAY_MS);
    doc.tooltip.hide();
    await elapse(TOOLTIP_GRACE_MS - 1);
    expect(shown()).not.toBeNull();
    shown()?.dispatchEvent(new Event('pointerenter'));
    await elapse(TOOLTIP_GRACE_MS);
    expect(shown()).not.toBeNull();
    doc.tooltip.hide();
    await elapse(TOOLTIP_GRACE_MS);
    expect(shown()).toBeNull();
  });

  it('hides on Escape', async () => {
    const doc = setup();
    doc.tooltip.show(doc.adapter, doc.marks()[0]);
    await elapse(DELAY_MS);
    press(document.body, { key: 'Escape' });
    expect(shown()).toBeNull();
  });
});

describe('NoteTooltip and the floating layer', () => {
  it('goes away when an editor opens and stays away while it is open', async () => {
    const doc = setup();
    const [mark] = doc.marks();
    doc.tooltip.show(doc.adapter, mark);
    await elapse(DELAY_MS);
    const editor = floatingLayer.enterEditor();
    expect(shown()).toBeNull();
    doc.tooltip.show(doc.adapter, mark);
    await elapse(DELAY_MS);
    expect(shown()).toBeNull();
    editor.dispose();
    doc.tooltip.show(doc.adapter, mark);
    await elapse(DELAY_MS);
    expect(shown()).not.toBeNull();
  });

  it('stops listening to the layer once disposed', async () => {
    const doc = setup();
    doc.tooltip.dispose();
    expect(doc.tooltip.isDisposed).toBe(true);
    const editor = floatingLayer.enterEditor();
    editor.dispose();
    expect(shown()).toBeNull();
  });
});
