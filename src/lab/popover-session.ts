import type { IRange } from '../core';
import type { HighlightActions } from './actions';
import { noteOf } from './listing';
import type { Problem } from './messages';
import type { PopoverView } from './popover-view';
import { ICapture, ISegment, textSegment } from './selection';
import type { IDocumentAdapter } from './sources';

export interface IMarkSession {
  readonly kind: 'mark';
  readonly adapter: IDocumentAdapter;
  readonly segment: ISegment;
  readonly index: number;
  readonly note: string;
  readonly color: string;
}

export interface IPendingSession {
  readonly kind: 'pending';
  readonly adapter: IDocumentAdapter;
  readonly segment: ISegment;
  readonly range: IRange;
}

export type Session = IMarkSession | IPendingSession;

export function activeElement(): HTMLElement | null {
  return document.activeElement instanceof HTMLElement
    ? document.activeElement
    : null;
}

export function markSession(
  adapter: IDocumentAdapter,
  segment: ISegment,
  defaultColor: string
): IMarkSession | null {
  const index = segment.touched[0];
  const highlight = segment.analysis.highlights[index];
  return highlight
    ? {
        kind: 'mark',
        adapter,
        segment,
        index,
        note: noteOf(segment.analysis, index),
        color: highlight.color ?? defaultColor
      }
    : null;
}

export function pendingSession(found: ICapture): IPendingSession | null {
  const [segment] = found.segments;
  const range = segment?.range ?? null;
  return segment && range && found.segments.length === 1
    ? { kind: 'pending', adapter: found.adapter, segment, range }
    : null;
}

export function failureOf(found: ICapture): Problem {
  if (found.failure) {
    return found.failure;
  }
  return found.segments.length > 0 ? 'needs-single-block' : 'no-selection';
}

export function selectionRange(): Range | null {
  const selection = window.getSelection();
  return selection && selection.rangeCount > 0
    ? selection.getRangeAt(0).cloneRange()
    : null;
}

async function saveMark(
  actions: HighlightActions,
  session: IMarkSession,
  view: PopoverView
): Promise<boolean> {
  const { adapter, segment, index } = session;
  const recolored = view.color !== session.color;
  if (
    recolored &&
    !(await actions.recolor(adapter, segment, index, view.color))
  ) {
    return false;
  }
  if (view.note.trim() === session.note.trim()) {
    return true;
  }
  const current = recolored ? textSegment(segment.source) : segment;
  return actions.setNote(adapter, current, index, view.note);
}

export function saveSession(
  actions: HighlightActions,
  session: Session,
  view: PopoverView
): Promise<boolean> {
  if (session.kind === 'mark') {
    return saveMark(actions, session, view);
  }
  const { adapter, segment, range } = session;
  return actions.highlightWithNote(
    adapter,
    segment,
    range,
    view.color,
    view.note
  );
}
