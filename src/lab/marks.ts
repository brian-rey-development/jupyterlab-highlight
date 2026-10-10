import { renderedOffset } from '../core';
import { RENDERED_SELECTOR } from './constants';
import { closestElement } from './ui';
import type { RenderedHosts } from './renderer';
import type { IDocumentAdapter, IMarkdownSource } from './sources';

export interface IMarkTarget {
  readonly host: HTMLElement;
  readonly source: IMarkdownSource;
  readonly index: number;
}

export interface IMarkAddress {
  readonly sourceIndex: number;
  readonly index: number;
}

export function markTarget(
  adapter: IDocumentAdapter,
  hosts: RenderedHosts,
  mark: HTMLElement
): IMarkTarget | null {
  const host = closestElement(mark, RENDERED_SELECTOR);
  const source = host ? adapter.sourceOfNode(host) : null;
  const index = host ? (hosts.get(host)?.marks.indexOf(mark) ?? -1) : -1;
  return host && source && index >= 0 ? { host, source, index } : null;
}

export function findMark(
  adapter: IDocumentAdapter,
  hosts: RenderedHosts,
  { sourceIndex, index }: IMarkAddress
): HTMLElement | null {
  const source = adapter.sources().find(s => s.index === sourceIndex);
  const host = source?.host() ?? null;
  const state = host ? hosts.get(host) : undefined;
  if (!source || !state) {
    return null;
  }
  const text = source.text();
  const current = source.isCell
    ? text === state.source
    : renderedOffset(text, state.source) !== null;
  return current ? (state.marks[index] ?? null) : null;
}

export function neighbourAddresses(
  sourceIndex: number,
  index: number,
  offsets: readonly number[]
): IMarkAddress[] {
  return offsets
    .map(offset => ({ sourceIndex, index: index + offset }))
    .filter(address => address.index >= 0);
}
