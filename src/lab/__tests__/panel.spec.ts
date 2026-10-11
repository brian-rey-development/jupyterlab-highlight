import { Widget } from '@lumino/widgets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HighlightPanel } from '../panel';
import { PANEL_REFRESH_MS } from '../constants';
import { panelFixture } from './panel-fixtures';

vi.mock('@jupyterlab/apputils', () => ({
  Notification: { warning: vi.fn(), error: vi.fn() },
  showDialog: vi.fn(),
  Dialog: { cancelButton: () => ({}), warnButton: () => ({}) }
}));

vi.mock('@jupyterlab/rendermime', () => ({
  removeMath: (text: string) => ({ text, math: [] })
}));

vi.mock('@jupyterlab/ui-components', async () => {
  const { Widget: Base } = await import('@lumino/widgets');
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');
  abstract class ReactWidget extends Base {
    private readonly _root = createRoot(this.node);
    update(): void {
      void act(() => this._root.render(this.render()));
    }
    protected abstract render(): React.ReactElement;
  }
  return { ReactWidget };
});

beforeEach(() => {
  vi.useFakeTimers();
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function shown(texts: string[]) {
  const fx = panelFixture(texts);
  const panel = new HighlightPanel(fx.deps);
  Widget.attach(panel, document.body);
  panel.setAdapter(fx.adapter);
  return { fx, panel };
}

describe('HighlightPanel', () => {
  it('lists the highlights of the adapter', () => {
    const { panel } = shown(['==a== ==b==']);
    expect(panel.node.querySelectorAll('.jp-hl-Panel-item')).toHaveLength(2);
    expect(panel.node.getAttribute('aria-label')).toBe('Highlights');
  });

  it('draws again after a markdown edit', () => {
    const { fx, panel } = shown(['==a==']);
    fx.sources[0].value = '==a== ==b==';
    fx.adapter.changed.emit();
    vi.advanceTimersByTime(PANEL_REFRESH_MS);
    expect(panel.node.querySelectorAll('.jp-hl-Panel-item')).toHaveLength(2);
  });

  it('does not draw again when no markdown text changed', () => {
    const { fx, panel } = shown(['==a==']);
    const update = vi.spyOn(panel, 'update');
    fx.adapter.changed.emit();
    vi.advanceTimersByTime(PANEL_REFRESH_MS);
    expect(update).not.toHaveBeenCalled();
  });

  it('shows an error instead of freezing when reading throws, then recovers', () => {
    const { fx, panel } = shown(['==a==']);
    const logged = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const read = vi.spyOn(fx.adapter, 'sources').mockImplementation(() => {
      throw new Error('boom');
    });
    fx.adapter.changed.emit();
    vi.advanceTimersByTime(PANEL_REFRESH_MS);
    expect(panel.node.textContent).toContain('Could not read this document.');
    fx.adapter.changed.emit();
    vi.advanceTimersByTime(PANEL_REFRESH_MS);
    expect(logged).toHaveBeenCalledTimes(1);
    read.mockRestore();
    fx.adapter.changed.emit();
    vi.advanceTimersByTime(PANEL_REFRESH_MS);
    expect(panel.node.textContent).not.toContain('Could not read');
    expect(panel.node.querySelectorAll('.jp-hl-Panel-item')).toHaveLength(1);
  });

  it('refreshes when shown again after being hidden', () => {
    const { fx, panel } = shown(['==a==']);
    panel.hide();
    fx.sources[0].value = '==a== ==b==';
    fx.adapter.changed.emit();
    expect(panel.node.querySelectorAll('.jp-hl-Panel-item')).toHaveLength(1);
    panel.show();
    expect(panel.node.querySelectorAll('.jp-hl-Panel-item')).toHaveLength(2);
  });

  it('draws the palette again when it changes', () => {
    const { fx, panel } = shown(['==a==']);
    const update = vi.spyOn(panel, 'update');
    fx.paletteChanged.emit([]);
    expect(update).toHaveBeenCalled();
  });

  it('switches documents and stops listening to the old one', () => {
    const { fx, panel } = shown(['==a==']);
    const other = panelFixture(['==b== ==c== ==d=='], { path: 'other.ipynb' });
    panel.setAdapter(other.adapter);
    expect(panel.node.querySelectorAll('.jp-hl-Panel-item')).toHaveLength(3);
    fx.sources[0].value = '==a== ==b==';
    fx.adapter.changed.emit();
    vi.advanceTimersByTime(PANEL_REFRESH_MS);
    expect(panel.node.querySelectorAll('.jp-hl-Panel-item')).toHaveLength(3);
  });

  it('shows the empty state without an adapter and disposes cleanly', () => {
    const { panel } = shown(['==a==']);
    panel.setAdapter(null);
    expect(panel.node.textContent).toContain('Open a markdown file');
    panel.dispose();
    expect(panel.isDisposed).toBe(true);
  });
});
