import { Signal } from '@lumino/signaling';
import { Widget } from '@lumino/widgets';
import { describe, expect, it, vi } from 'vitest';
import { INotebookPanel, NotebookAdapter } from '../notebook-adapter';

const { FakeCell } = await vi.hoisted(async () => {
  const { Widget: Base } = await import('@lumino/widgets');
  class Cell extends Base {
    readOnly = false;
    rendered = true;
    locked = false;
    value = '';
    readonly update = vi.fn();
    readonly model = {
      sharedModel: {
        getMetadata: (key: string) =>
          key === 'editable' && this.locked ? false : undefined,
        getSource: () => this.value,
        updateSource: (start: number, end: number, text = '') => {
          this.value =
            this.value.slice(0, start) + text + this.value.slice(end);
        },
        transact: (fn: () => void) => fn()
      }
    };
  }
  return { FakeCell: Cell };
});

vi.mock('@jupyterlab/cells', () => ({ MarkdownCell: FakeCell }));

function markdownCell(value: string): InstanceType<typeof FakeCell> {
  const cell = new FakeCell();
  cell.value = value;
  const output = document.createElement('div');
  output.className = 'jp-MarkdownOutput';
  cell.node.append(output);
  return cell;
}

class FakePanel extends Widget implements INotebookPanel {
  readonly changes = new Signal<unknown, void>(this);
  readonly save = vi.fn(async () => undefined);
  readonly scrolled: Widget[] = [];
  readOnly = false;
  widgets: Widget[] = [];
  transactions = 0;
  activeCellIndex = 0;

  readonly content = {
    widgets: this.widgets,
    modelContentChanged: this.changes,
    model: {
      sharedModel: {
        transact: (fn: () => void) => {
          this.transactions += 1;
          fn();
        }
      }
    },
    activeCellIndex: 0,
    scrollToCell: async (cell: Widget) => {
      this.scrolled.push(cell);
    }
  };

  get context(): INotebookPanel['context'] {
    return {
      path: 'nb/a.ipynb',
      save: this.save,
      model: { readOnly: this.readOnly }
    };
  }
}

function notebook(...cells: Widget[]) {
  const panel = new FakePanel();
  panel.widgets.push(...cells);
  panel.node.append(...cells.map(cell => cell.node));
  return { panel, adapter: new NotebookAdapter(panel) };
}

describe('NotebookAdapter', () => {
  it('lists markdown cells only, keeping their notebook index', () => {
    const first = markdownCell('==a==');
    const code = new Widget();
    const second = markdownCell('plain');
    const { adapter } = notebook(first, code, second);
    const sources = adapter.sources();
    expect(sources.map(s => s.index)).toEqual([0, 2]);
    expect(sources.map(s => s.text())).toEqual(['==a==', 'plain']);
    expect(sources[0].isCell).toBe(true);
    expect(adapter).toMatchObject({ isNotebook: true, path: 'nb/a.ipynb' });
  });

  it('finds the source of a node inside a markdown cell', () => {
    const cell = markdownCell('x');
    const code = new Widget();
    const { adapter } = notebook(cell, code);
    expect(adapter.sourceOfNode(cell.node)?.index).toBe(0);
    expect(adapter.sourceOfNode(code.node)).toBeNull();
  });

  it('has no source for a node outside every cell', () => {
    const { adapter } = notebook(markdownCell('x'));
    expect(adapter.sourceOfNode(document.createElement('p'))).toBeNull();
  });

  it('hosts only rendered cells and reports locks and read only cells', () => {
    const cell = markdownCell('x');
    const { adapter } = notebook(cell);
    const [source] = adapter.sources();
    expect(source.host()).toBe(cell.node.querySelector('.jp-MarkdownOutput'));
    expect(source.isEditable()).toBe(true);
    cell.rendered = false;
    expect(source.host()).toBeNull();
    cell.locked = true;
    expect(source.isEditable()).toBe(false);
    cell.locked = false;
    cell.readOnly = true;
    expect(source.isEditable()).toBe(false);
  });

  it('edits cell text, refreshes the cell and notices disposal', () => {
    const cell = markdownCell('hello');
    const { adapter } = notebook(cell);
    const [source] = adapter.sources();
    source.apply([{ start: 0, end: 1, text: 'J' }]);
    expect(cell.value).toBe('Jello');
    source.refresh();
    expect(cell.update).toHaveBeenCalledTimes(1);
    cell.dispose();
    expect(source.isAlive()).toBe(false);
  });

  it('groups edits in the notebook transaction', () => {
    const { adapter, panel } = notebook(markdownCell('x'));
    const fn = vi.fn();
    adapter.transact(fn);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(panel.transactions).toBe(1);
  });

  it('runs a transaction directly without a model', () => {
    const { adapter, panel } = notebook(markdownCell('x'));
    Reflect.set(panel.content, 'model', null);
    const fn = vi.fn();
    adapter.transact(fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('reveals a cell by activating and scrolling to it', async () => {
    const cell = markdownCell('x');
    const { adapter, panel } = notebook(new Widget(), cell);
    await adapter.reveal({ ...adapter.sources()[0], index: 1 });
    expect(panel.content.activeCellIndex).toBe(1);
    expect(panel.scrolled).toEqual([cell]);
    await adapter.reveal({ ...adapter.sources()[0], index: 9 });
    expect(panel.scrolled).toHaveLength(1);
  });

  it('reads read only state, saves and forwards changes until disposed', async () => {
    const { adapter, panel } = notebook(markdownCell('x'));
    panel.readOnly = true;
    expect(adapter.readOnly).toBe(true);
    await adapter.save();
    expect(panel.save).toHaveBeenCalledTimes(1);
    const slot = vi.fn();
    adapter.changed.connect(slot);
    panel.changes.emit();
    adapter.dispose();
    panel.changes.emit();
    expect(slot).toHaveBeenCalledTimes(1);
    expect(adapter.isDisposed).toBe(true);
  });
});
