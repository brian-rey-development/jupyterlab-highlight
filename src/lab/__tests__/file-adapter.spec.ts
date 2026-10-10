import { Signal } from '@lumino/signaling';
import { Widget } from '@lumino/widgets';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IMarkdownDocument, MarkdownFileAdapter } from '../file-adapter';
import type { ITextModel } from '../text-source';

class FakeDocument extends Widget implements IMarkdownDocument {
  readonly changes = new Signal<unknown, void>(this);
  readonly rendered = document.createElement('div');
  readonly updates = vi.fn();
  readonly activate = vi.fn();
  readonly save = vi.fn(async () => undefined);
  value = 'hello';
  readOnly = false;
  usable = true;

  readonly content = {
    node: this.node,
    renderer: { node: this.rendered },
    update: this.updates
  };

  get context(): IMarkdownDocument['context'] {
    const shared: ITextModel | null = this.usable ? this._text() : null;
    return {
      path: 'notes/a.md',
      save: this.save,
      model: {
        readOnly: this.readOnly,
        contentChanged: this.changes,
        sharedModel: shared
      }
    };
  }

  constructor() {
    super();
    this.node.append(this.rendered);
  }

  private _text(): ITextModel {
    return {
      getSource: () => this.value,
      updateSource: (start, end, text = '') => {
        this.value = this.value.slice(0, start) + text + this.value.slice(end);
      },
      transact: fn => fn()
    };
  }
}

const created: MarkdownFileAdapter[] = [];

function adapterOf(doc: IMarkdownDocument): MarkdownFileAdapter {
  const adapter = new MarkdownFileAdapter(doc);
  created.push(adapter);
  return adapter;
}

afterEach(() => created.splice(0).forEach(adapter => adapter.dispose()));

describe('MarkdownFileAdapter', () => {
  it('describes the document', () => {
    const doc = new FakeDocument();
    const adapter = adapterOf(doc);
    expect(adapter.path).toBe('notes/a.md');
    expect(adapter.isNotebook).toBe(false);
    expect(adapter.readOnly).toBe(false);
    doc.readOnly = true;
    expect(adapter.readOnly).toBe(true);
  });

  it('exposes one editable source that reads and edits the model', () => {
    const doc = new FakeDocument();
    const adapter = adapterOf(doc);
    const [source, ...rest] = adapter.sources();
    expect(rest).toHaveLength(0);
    expect(source).toMatchObject({ index: 0, isCell: false });
    expect(source.text()).toBe('hello');
    expect(source.isEditable()).toBe(true);
    expect(source.host()).toBe(doc.rendered);
    source.apply([{ start: 0, end: 1, text: 'J' }]);
    expect(doc.value).toBe('Jello');
    source.refresh();
    expect(doc.updates).toHaveBeenCalledTimes(1);
  });

  it('has no source while the model is not a text model', () => {
    const doc = new FakeDocument();
    doc.usable = false;
    const adapter = adapterOf(doc);
    expect(adapter.sources()).toEqual([]);
    expect(adapter.sourceOfNode(doc.rendered)).toBeNull();
  });

  it('finds the source of a node inside the viewer only', () => {
    const doc = new FakeDocument();
    const adapter = adapterOf(doc);
    expect(adapter.sourceOfNode(doc.rendered)?.index).toBe(0);
    expect(adapter.sourceOfNode(document.createElement('p'))).toBeNull();
  });

  it('tracks whether the widget is gone through its sources', () => {
    const doc = new FakeDocument();
    const adapter = adapterOf(doc);
    const [source] = adapter.sources();
    expect(source.isAlive()).toBe(true);
    doc.dispose();
    expect(source.isAlive()).toBe(false);
  });

  it('runs transactions directly, saves and reveals', async () => {
    const doc = new FakeDocument();
    const adapter = adapterOf(doc);
    const fn = vi.fn();
    adapter.transact(fn);
    expect(fn).toHaveBeenCalledTimes(1);
    await adapter.save();
    expect(doc.save).toHaveBeenCalledTimes(1);
    await adapter.reveal();
    expect(doc.activate).toHaveBeenCalledTimes(1);
  });

  it('forwards content changes until disposed', () => {
    const doc = new FakeDocument();
    const adapter = adapterOf(doc);
    const slot = vi.fn();
    adapter.changed.connect(slot);
    doc.changes.emit();
    expect(slot).toHaveBeenCalledTimes(1);
    adapter.dispose();
    doc.changes.emit();
    expect(slot).toHaveBeenCalledTimes(1);
    expect(adapter.isDisposed).toBe(true);
    adapter.dispose();
  });
});
