import { analyze } from '../analyze';
import type { IEdit } from '../diff';
import type { IAnalysis, IHighlight, INoteLink } from '../model';
import {
  neutralizeDefinitions,
  normalizeNote,
  serializeDefinition
} from '../notes';
import type { IRange } from '../range';
import {
  isNoteLabel,
  nextNoteLabel,
  normalizeLabel,
  noteReference
} from '../syntax';
import { planHighlightDetailed } from './highlight';
import { definitionRemoval, releasedDefinitions } from './remove';
import { fail, IChange, IPlanOptions, PlanResult, succeed } from './result';
import { IExpectedHighlight, mapEnd, mapStart, verifyEdit } from './verify';

const DEFINITION_SEPARATOR = '\n\n';
const TRAILING_SPACE = /\s*$/;

function contentEnd(source: string): number {
  return source.length - (TRAILING_SPACE.exec(source)?.[0].length ?? 0);
}

function appendDefinition(
  source: string,
  label: string,
  markdown: string
): IEdit {
  const at = contentEnd(source);
  return {
    start: at,
    end: at,
    text: DEFINITION_SEPARATOR + serializeDefinition(label, markdown)
  };
}

/** Same-offset insertions are merged so their relative order is kept. */
function combine(edits: readonly IEdit[]): IEdit[] {
  const out: IEdit[] = [];
  for (const edit of edits) {
    const last = out[out.length - 1];
    const sameInsert =
      last &&
      last.start === edit.start &&
      last.end === edit.start &&
      edit.end === edit.start;
    out[sameInsert ? out.length - 1 : out.length] = sameInsert
      ? { ...last, text: last.text + edit.text }
      : edit;
  }
  return out;
}

function takenLabels(analysis: IAnalysis): Set<string> {
  return new Set([
    ...analysis.definitions.keys(),
    ...analysis.referenceCounts.keys()
  ]);
}

interface INoteEdits {
  readonly edits: IEdit[];
  readonly identifier: string;
}

function existingNoteEdits(
  analysis: IAnalysis,
  note: INoteLink,
  markdown: string
): INoteEdits {
  const def = analysis.definitions.get(note.identifier);
  const edits = def
    ? [{ ...def.range, text: serializeDefinition(def.label, markdown) }]
    : [appendDefinition(analysis.source, note.label, markdown)];
  return { edits, identifier: note.identifier };
}

function newNoteEdits(
  analysis: IAnalysis,
  h: IHighlight,
  label: string,
  markdown: string
): INoteEdits {
  const at = h.close.end;
  const ref = { start: at, end: at, text: noteReference(label) };
  const definition = appendDefinition(analysis.source, label, markdown);
  return {
    edits: combine([ref, definition]),
    identifier: normalizeLabel(label)
  };
}

function noteEdits(
  analysis: IAnalysis,
  h: IHighlight,
  markdown: string,
  prefix: string
): INoteEdits | null {
  if (h.note) {
    return existingNoteEdits(analysis, h.note, markdown);
  }
  const label = nextNoteLabel(prefix, takenLabels(analysis));
  return isNoteLabel(label) ? newNoteEdits(analysis, h, label, markdown) : null;
}

function noteChange(
  kind: IChange['kind'],
  h: IHighlight,
  note: string | null
): IChange {
  return { kind, text: h.text, color: h.color, note };
}

function expectedNoted(
  h: IHighlight,
  { edits, identifier }: INoteEdits
): IExpectedHighlight {
  return {
    start: mapStart(edits, h.open.start),
    end: mapEnd(edits, h.close.end),
    color: h.color,
    note: identifier
  };
}

function verifyNote(
  analysis: IAnalysis,
  h: IHighlight,
  planned: INoteEdits,
  markdown: string
): PlanResult {
  const { edits, identifier } = planned;
  const expected = expectedNoted(h, planned);
  const verified = verifyEdit(analysis, edits, new Set([h.index]), [expected]);
  const stored = verified?.analysis.definitions.get(identifier)?.markdown;
  if (!verified || stored !== markdown) {
    return fail('unsafe-markup');
  }
  return succeed(analysis.source, verified.source, [
    noteChange('note-set', h, identifier)
  ]);
}

function removeNoteEdits(analysis: IAnalysis, note: INoteLink): IEdit[] {
  const released = releasedDefinitions(analysis, [note.identifier]);
  return [
    { ...note.ref, text: '' },
    ...released.map(d => definitionRemoval(analysis.source, d))
  ].sort((a, b) => a.start - b.start);
}

/** Remove the note reference of a highlight, and its definition if unused. */
export function planRemoveNote(analysis: IAnalysis, index: number): PlanResult {
  const h = analysis.highlights[index];
  if (!h?.note) {
    return fail(h ? 'no-note' : 'unknown-highlight');
  }
  const edits = removeNoteEdits(analysis, h.note);
  const expected = {
    start: h.open.start,
    end: h.close.end,
    color: h.color,
    note: null
  };
  const verified = verifyEdit(analysis, edits, new Set([index]), [expected]);
  if (!verified) {
    return fail('unsafe-markup');
  }
  const change = noteChange('note-removed', h, null);
  return succeed(analysis.source, verified.source, [change]);
}

/**
 * Attach, replace or (with an empty note) remove the note of a highlight.
 * Notes are stored as footnotes, `==text==[^hl-1]` plus a definition at
 * the end of the document or cell.
 */
export function planSetNote(
  analysis: IAnalysis,
  index: number,
  markdown: string,
  options: IPlanOptions
): PlanResult {
  const h = analysis.highlights[index];
  if (!h) {
    return fail('unknown-highlight');
  }
  const note = neutralizeDefinitions(normalizeNote(markdown));
  if (note === '') {
    return h.note ? planRemoveNote(analysis, index) : fail('unchanged');
  }
  const planned = noteEdits(analysis, h, note, options.notePrefix);
  return planned
    ? verifyNote(analysis, h, planned, note)
    : fail('invalid-label');
}

/** Highlight a fresh selection and attach a note to it in one edit. */
export function planHighlightWithNote(
  analysis: IAnalysis,
  selection: IRange,
  color: string,
  markdown: string,
  options: IPlanOptions
): PlanResult {
  const plan = planHighlightDetailed(analysis, selection, color, options);
  if (!plan.result.ok) {
    return plan.result;
  }
  if (plan.created.length !== 1) {
    return fail('needs-single-block');
  }
  const { source, changes } = plan.result;
  const step = { highlighted: source, start: plan.created[0], changes };
  return chainNote(analysis.source, step, markdown, options);
}

interface IHighlighted {
  readonly highlighted: string;
  readonly start: number;
  readonly changes: readonly IChange[];
}

function chainNote(
  original: string,
  step: IHighlighted,
  markdown: string,
  options: IPlanOptions
): PlanResult {
  const next = analyze(step.highlighted);
  const index = next.highlights.findIndex(h => h.open.start === step.start);
  const noted = planSetNote(next, index, markdown, options);
  if (!noted.ok) {
    return noted;
  }
  return succeed(original, noted.source, [...step.changes, ...noted.changes]);
}
