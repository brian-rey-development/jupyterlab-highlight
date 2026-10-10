import { diffText, IEdit } from '../diff';

/**
 * Why a plan was refused. Each reason maps to a precise, translated
 * message in the UI. The document is never touched when a plan fails.
 */
export type FailureReason =
  | 'empty-selection'
  | 'outside-text'
  | 'in-code'
  | 'in-math'
  | 'in-html'
  | 'unsafe-markup'
  | 'too-large'
  | 'conflicting-notes'
  | 'no-highlight'
  | 'no-note'
  | 'unknown-highlight'
  | 'invalid-color'
  | 'invalid-label'
  | 'unchanged'
  | 'needs-single-block';

export type ChangeKind =
  'added' | 'removed' | 'recolored' | 'note-set' | 'note-removed';

export interface IChange {
  readonly kind: ChangeKind;
  /** Visible text of the highlight concerned. */
  readonly text: string;
  /** Color written in the markup, null for the unprefixed default color. */
  readonly color: string | null;
  readonly note: string | null;
}

export interface IPlanSuccess {
  readonly ok: true;
  readonly source: string;
  /** Minimal edits against the original source, ascending, non-overlapping. */
  readonly edits: readonly IEdit[];
  readonly changes: readonly IChange[];
}

export interface IPlanFailure {
  readonly ok: false;
  readonly reason: FailureReason;
}

export type PlanResult = IPlanSuccess | IPlanFailure;

export interface IPlanOptions {
  /** Palette color used for `==text==` without a prefix. */
  readonly defaultColor: string;
  /** Prefix for generated note labels, `hl-` gives `[^hl-1]`. */
  readonly notePrefix: string;
}

export function fail(reason: FailureReason): IPlanFailure {
  return { ok: false, reason };
}

export function succeed(
  original: string,
  source: string,
  changes: readonly IChange[]
): PlanResult {
  if (source === original) {
    return fail('unchanged');
  }
  return { ok: true, source, edits: diffText(original, source), changes };
}
