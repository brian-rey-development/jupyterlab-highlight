// @vitest-environment jsdom
import './polyfill';
import { Widget } from '@lumino/widgets';
import { describe, expect, it, vi } from 'vitest';
import { TrackedDocuments } from '../documents';
import { fakeAdapter } from './fakes';

function create(current: () => Widget | null = () => null) {
  return new TrackedDocuments(current);
}

describe('TrackedDocuments', () => {
  it('announces and finds an added adapter', () => {
    const documents = create();
    const added = vi.fn();
    documents.added.connect(added);
    const adapter = fakeAdapter([]);
    documents.add(adapter);
    expect(added).toHaveBeenCalledWith(documents, adapter);
    expect(documents.adapterOf(adapter.widget)).toBe(adapter);
  });

  it('disposes a second adapter for the same widget and what it owns', () => {
    const documents = create();
    const first = fakeAdapter([]);
    documents.add(first);
    const second = fakeAdapter([]);
    Reflect.set(second, 'widget', first.widget);
    const owned = { isDisposed: false, dispose: vi.fn() };
    documents.add(second, owned);
    expect(second.isDisposed).toBe(true);
    expect(owned.dispose).toHaveBeenCalledTimes(1);
    expect(documents.adapterOf(first.widget)).toBe(first);
  });

  it('releases an adapter when its widget goes away', () => {
    const documents = create();
    const adapter = fakeAdapter([]);
    const owned = { isDisposed: false, dispose: vi.fn() };
    const removed = vi.fn();
    documents.removed.connect(removed);
    documents.add(adapter, owned);
    adapter.widget.dispose();
    expect(removed).toHaveBeenCalledWith(documents, adapter);
    expect(adapter.isDisposed).toBe(true);
    expect(owned.dispose).toHaveBeenCalledTimes(1);
    expect(documents.adapterOf(adapter.widget)).toBeNull();
  });

  it('remembers the last current adapter while another widget has focus', () => {
    const state: { widget: Widget | null } = { widget: null };
    const documents = create(() => state.widget);
    const adapter = fakeAdapter([]);
    documents.add(adapter);
    state.widget = adapter.widget;
    expect(documents.current()).toBe(adapter);
    state.widget = new Widget();
    expect(documents.current()).toBe(adapter);
  });

  it('forgets the remembered adapter once it is released', () => {
    const state: { widget: Widget | null } = { widget: null };
    const documents = create(() => state.widget);
    const adapter = fakeAdapter([]);
    documents.add(adapter);
    state.widget = adapter.widget;
    documents.current();
    adapter.widget.dispose();
    expect(documents.current()).toBeNull();
  });

  it('releases everything on dispose and refuses new adapters', () => {
    const documents = create();
    const adapter = fakeAdapter([]);
    documents.add(adapter);
    documents.dispose();
    expect(adapter.isDisposed).toBe(true);
    const late = fakeAdapter([]);
    documents.add(late);
    expect(late.isDisposed).toBe(true);
    expect(documents.isDisposed).toBe(true);
  });
});
