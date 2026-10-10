import type { IDocumentAdapter, IMarkdownSource } from './sources';

export type Refusal = 'stale' | 'read-only' | 'locked';

export function refusalOf(
  adapter: IDocumentAdapter,
  sources: readonly IMarkdownSource[]
): Refusal | null {
  if (adapter.isDisposed) {
    return 'stale';
  }
  if (adapter.readOnly) {
    return 'read-only';
  }
  return sources.some(s => !s.isEditable()) ? 'locked' : null;
}
