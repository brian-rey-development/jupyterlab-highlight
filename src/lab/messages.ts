import type { TranslationBundle } from '@jupyterlab/translation';
import type { FailureReason } from '../core';

/** Reasons the selection could not be turned into a source range. */
export type CaptureFailure =
  'no-selection' | 'not-rendered' | 'stale' | 'unmapped' | 'parser-mismatch';

export type Problem = FailureReason | CaptureFailure;

/** One precise, translated sentence per reason. The document is untouched. */
// eslint-disable-next-line max-lines-per-function -- exhaustive message table
export function problemMessage(
  trans: TranslationBundle,
  problem: Problem
): string {
  switch (problem) {
    case 'empty-selection':
    case 'no-selection':
      return trans.__('Select some text in rendered markdown first.');
    case 'outside-text':
      return trans.__(
        'The selection does not contain text that can be highlighted.'
      );
    case 'in-code':
      return trans.__('Code blocks cannot be highlighted.');
    case 'in-math':
      return trans.__(
        'Math cannot be highlighted on its own. Include some text around it.'
      );
    case 'in-html':
      return trans.__(
        'Raw HTML cannot be highlighted. Edit the source instead.'
      );
    case 'unsafe-markup':
      return trans.__(
        'Highlighting exactly this range would change how the surrounding formatting renders. Try a slightly larger or smaller selection.'
      );
    case 'parser-mismatch':
      return trans.__(
        'This change would render differently in JupyterLab than intended, so it was not applied. Try a different selection.'
      );
    case 'conflicting-notes':
      return trans.__(
        'The selection overlaps highlights that each have their own note. Select only one of them.'
      );
    case 'no-highlight':
      return trans.__('The selection does not touch any highlight.');
    case 'no-note':
      return trans.__('This highlight has no note.');
    case 'unknown-highlight':
    case 'stale':
      return trans.__(
        'The document changed since it was displayed. Try again in a moment.'
      );
    case 'not-rendered':
      return trans.__(
        'Render the markdown first, then select text in the rendered view.'
      );
    case 'unmapped':
      return trans.__(
        'Part of the selection is generated content (for example rendered HTML) and has no place in the source.'
      );
    case 'invalid-color':
      return trans.__('That color is not in the palette.');
    case 'invalid-label':
      return trans.__('The note label prefix in the settings is not valid.');
    case 'unchanged':
      return trans.__('Nothing to change.');
    case 'needs-single-block':
      return trans.__(
        'A note can only be attached to a selection within one paragraph.'
      );
  }
}
