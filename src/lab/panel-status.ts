import type { TranslationBundle } from '@jupyterlab/translation';
import { skippedNames } from './listing';
import type { IPanelData } from './panel-data';
import { MAX_SKIPPED_LISTED } from './ui-constants';

export function statusText(trans: TranslationBundle, data: IPanelData): string {
  if (!data.adapter) {
    return trans.__(
      'Open a markdown file or a notebook to see its highlights.'
    );
  }
  return data.rows.length === 0 && data.orphans.length === 0
    ? trans.__(
        'No highlights yet. Select text in rendered markdown and choose Highlight.'
      )
    : '';
}

function moreText(
  trans: TranslationBundle,
  names: string,
  more: number
): string {
  return more > 0 ? `${names}, ${trans.__('%1 more', more)}` : names;
}

export function skippedText(
  trans: TranslationBundle,
  data: IPanelData
): string {
  if (!data.adapter?.isNotebook) {
    return trans.__('Some content is too large to analyze and is not listed.');
  }
  const listed = data.skipped.slice(0, MAX_SKIPPED_LISTED);
  const names = skippedNames(
    trans,
    true,
    listed.map(index => ({ index }))
  );
  const more = data.skipped.length - listed.length;
  return trans.__(
    'These cells are too large to analyze and are not listed (%1).',
    moreText(trans, names, more)
  );
}
