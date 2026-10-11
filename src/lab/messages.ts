import type { TranslationBundle } from '@jupyterlab/translation';
import type { FailureReason } from '../core';

export type CaptureFailure =
  'no-selection' | 'not-rendered' | 'stale' | 'unmapped' | 'parser-mismatch';

export type Problem =
  | FailureReason
  | CaptureFailure
  | 'read-only'
  | 'locked'
  | 'parser-error'
  | 'too-large'
  | 'edit-failed'
  | 'jump-failed';

type SelectionProblem =
  | 'no-selection'
  | 'empty-selection'
  | 'outside-text'
  | 'unmapped'
  | 'needs-single-block';
type ContentProblem =
  'in-code' | 'in-math' | 'in-html' | 'unsafe-markup' | 'parser-mismatch';
type HighlightProblem =
  | 'no-highlight'
  | 'no-note'
  | 'conflicting-notes'
  | 'unknown-highlight'
  | 'unchanged';
type StateProblem =
  'stale' | 'not-rendered' | 'jump-failed' | 'invalid-color' | 'invalid-label';
type RefusalProblem =
  'read-only' | 'locked' | 'parser-error' | 'too-large' | 'edit-failed';

function selectionMessages(
  trans: TranslationBundle
): Record<SelectionProblem, string> {
  return {
    'no-selection': trans.__('Select some text in rendered markdown first.'),
    'empty-selection': trans.__('Select some text in rendered markdown first.'),
    'outside-text': trans.__(
      'The selection has no text that can be highlighted.'
    ),
    unmapped: trans.__(
      'That text is part of the generated notes section, which cannot be highlighted. Select text in the body.'
    ),
    'needs-single-block': trans.__(
      'A note can only be attached to a selection within one paragraph.'
    )
  };
}

function contentMessages(
  trans: TranslationBundle
): Record<ContentProblem, string> {
  return {
    'in-code': trans.__('Code blocks cannot be highlighted.'),
    'in-math': trans.__(
      'Math cannot be highlighted on its own. Include some text around it.'
    ),
    'in-html': trans.__(
      'Raw HTML cannot be highlighted. Edit the source instead.'
    ),
    'unsafe-markup': trans.__(
      'Highlighting exactly this range would change how the surrounding formatting renders. Try a slightly larger or smaller selection.'
    ),
    'parser-mismatch': trans.__(
      'This change would render differently in JupyterLab than intended, so it was not applied. Try a different selection.'
    )
  };
}

function highlightMessages(
  trans: TranslationBundle
): Record<HighlightProblem, string> {
  return {
    'no-highlight': trans.__('The selection does not touch any highlight.'),
    'no-note': trans.__('This highlight has no note.'),
    'conflicting-notes': trans.__(
      'The selection overlaps highlights that each have their own note. Select only one of them.'
    ),
    'unknown-highlight': trans.__('That highlight no longer exists.'),
    unchanged: trans.__('The highlight already has this color.')
  };
}

function stateMessages(trans: TranslationBundle): Record<StateProblem, string> {
  return {
    stale: trans.__(
      'The document changed since it was displayed. Try again in a moment.'
    ),
    'not-rendered': trans.__(
      'Render the markdown first, then select text in the rendered view.'
    ),
    'jump-failed': trans.__(
      'The highlight could not be found in the rendered view. Render the markdown and try again.'
    ),
    'invalid-color': trans.__(
      'That color is not in the palette. Check Settings > Settings Editor > Highlight.'
    ),
    'invalid-label': trans.__(
      'The note label prefix in the settings is not valid.'
    )
  };
}

function refusalMessages(
  trans: TranslationBundle
): Record<RefusalProblem, string> {
  return {
    'read-only': trans.__('This document is read-only.'),
    locked: trans.__('This cell is locked and cannot be edited.'),
    'parser-error': trans.__(
      'The markdown renderer failed while checking this change, so it was not applied.'
    ),
    'too-large': trans.__(
      'This text is too large or too deeply nested to analyze, so it cannot be edited here.'
    ),
    'edit-failed': trans.__('The edit could not be applied.')
  };
}

function problemMessages(trans: TranslationBundle): Record<Problem, string> {
  return {
    ...selectionMessages(trans),
    ...contentMessages(trans),
    ...highlightMessages(trans),
    ...stateMessages(trans),
    ...refusalMessages(trans)
  };
}

export function problemMessage(
  trans: TranslationBundle,
  problem: Problem
): string {
  return problemMessages(trans)[problem];
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function changedMessage(trans: TranslationBundle): string {
  return trans.__(
    'The document changed. Copy your note, then reopen the editor.'
  );
}
