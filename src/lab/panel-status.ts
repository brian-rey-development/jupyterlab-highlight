import type { TranslationBundle } from '@jupyterlab/translation';
import { skippedNames } from './listing';
import type { IPanelData } from './panel-data';
import { MAX_SKIPPED_LISTED } from './constants';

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

function cellsText(trans: TranslationBundle, data: IPanelData): string {
  const listed = data.skipped.slice(0, MAX_SKIPPED_LISTED);
  const names = skippedNames(
    trans,
    true,
    listed.map(index => ({ index }))
  );
  const more = data.skipped.length - listed.length;
  return trans._n(
    'This cell is too large to analyze and is not listed (%2).',
    'These cells are too large to analyze and are not listed (%2).',
    data.skipped.length,
    moreText(trans, names, more)
  );
}

export function skippedText(
  trans: TranslationBundle,
  data: IPanelData
): string {
  return data.adapter?.isNotebook
    ? cellsText(trans, data)
    : trans.__('Some content is too large to analyze and is not listed.');
}
