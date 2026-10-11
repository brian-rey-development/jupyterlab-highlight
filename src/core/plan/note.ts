import type { IEdit } from '../diff';
import type { IAnalysis, IHighlight, INoteLink } from '../model';
import {
  detectEol,
  neutralizeDefinitions,
  normalizeNote,
  serializeDefinition
} from '../notes';
import {
  isNoteLabel,
  nextNoteLabel,
  normalizeLabel,
  noteReference
} from '../syntax';
import {
  appendDefinition,
  releasedDefinitionEdits,
  takenLabels
} from './definitions';
import { byStart } from '../range';
import { editMapper } from './mapping';
import { fail, IChange, IPlanOptions, PlanResult, succeed } from './result';
import { IExpectedHighlight, IVerifiedEdit, verifyEdit } from './verify';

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
    ? [
        {
          ...def.range,
          text: serializeDefinition(
            def.label,
            markdown,
            detectEol(analysis.source)
          )
        }
      ]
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
  const mapper = editMapper(edits);
  return {
    start: mapper.start(h.open.start),
    end: mapper.end(h.close.end),
    color: h.color,
    note: identifier
  };
}

function onlyAdds(
  before: IAnalysis,
  verified: IVerifiedEdit,
  identifier: string
): boolean {
  const expected = new Set([...before.definitions.keys(), identifier]);
  const actual = verified.analysis.definitions;
  return (
    actual.size === expected.size && [...expected].every(id => actual.has(id))
  );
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
  if (!verified.ok) {
    return fail(verified.reason);
  }
  const stored = verified.analysis.definitions.get(identifier)?.markdown;
  if (!onlyAdds(analysis, verified, identifier) || stored !== markdown) {
    return fail('unsafe-markup');
  }
  const change = noteChange('note-set', h, identifier);
  return succeed(analysis.source, verified.source, [change]);
}

function removeNoteEdits(analysis: IAnalysis, note: INoteLink): IEdit[] {
  return [
    { ...note.ref, text: '' },
    ...releasedDefinitionEdits(analysis, [note])
  ].sort(byStart);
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
  if (!verified.ok) {
    return fail(verified.reason);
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
