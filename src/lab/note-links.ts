import type { INoteLinkTarget } from '../core';
import { create } from './ui';

/** Real anchors with text set through textContent, so no markup is parsed. */
export function buildAnchor(link: INoteLinkTarget): HTMLAnchorElement {
  const anchor = create('a', '', {
    href: link.url,
    target: '_blank',
    rel: 'noopener noreferrer'
  });
  anchor.textContent = link.text;
  return anchor;
}
