import type { RenderedHosts } from './hosts';
import type { ICapture } from './selection';

export function touchedMark(
  found: ICapture,
  hosts: RenderedHosts
): HTMLElement | null {
  const [segment] = found.segments;
  const host = segment?.source.host();
  const state = host ? hosts.get(host) : undefined;
  return state?.marks[segment.touched[0]] ?? null;
}
