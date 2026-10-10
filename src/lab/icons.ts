import { LabIcon } from '@jupyterlab/ui-components';
import { EXTENSION_ID } from './constants';

const HIGHLIGHT_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"><path class="jp-icon3 jp-icon-selectable" fill="#616161" d="M3 20h18v2H3z"/><path class="jp-icon3 jp-icon-selectable" fill="#616161" d="M15.2 3.3 4 14.5V18h3.5L18.7 6.8z"/><path class="jp-icon-accent2 jp-icon-selectable" fill="#fdd835" d="m16.6 1.9 3.5 3.5 1.1-1.1a1 1 0 0 0 0-1.4l-2.1-2.1a1 1 0 0 0-1.4 0z"/></svg>`;

export const highlightIcon = new LabIcon({
  name: `${EXTENSION_ID}:highlight`,
  svgstr: HIGHLIGHT_ICON_SVG
});
