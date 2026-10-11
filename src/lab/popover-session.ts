import { IRange, wholeRange } from '../core';
import type { HighlightActions } from './actions';
import type { RenderedHosts } from './hosts';
import { noteOf } from './listing';
import type { Problem } from './messages';
import { resolveLive } from './note-save';
import type { PopoverView } from './popover-view';
import type { ICapture } from './selection';
import type { ISegment } from './segments';
import type { IDocumentAdapter } from './sources';
import { isCurrent } from './steps';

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

type SaveActions = Pick<
  HighlightActions,
  'recolor' | 'setNote' | 'recolorWithNote' | 'highlightWithNote'
>;
type SaveView = Pick<PopoverView, 'color' | 'note'>;

function saveRecolor(
  actions: SaveActions,
  { adapter, segment, index }: IMarkSession,
  view: SaveView,
  renoted: boolean
): Promise<boolean> {
  if (renoted) {
    const { color, note } = view;
    return actions.recolorWithNote(adapter, segment, index, color, note);
  }
  return actions.recolor(adapter, segment, index, view.color);
}

function saveMark(
  actions: SaveActions,
  session: IMarkSession,
  view: SaveView
): Promise<boolean> {
  const { adapter, segment, index } = session;
  const renoted = view.note.trim() !== session.note.trim();
  if (view.color !== session.color) {
    return saveRecolor(actions, session, view, renoted);
  }
  const noop = Promise.resolve(true);
  return renoted ? actions.setNote(adapter, segment, index, view.note) : noop;
}

export function saveSession(
  actions: SaveActions,
  session: Session,
  view: SaveView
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

export function liveMark(
  hosts: RenderedHosts,
  session: IMarkSession
): IMarkSession | null {
  const live = resolveLive(hosts, session.segment, session.index);
  return live && { ...session, segment: live.segment };
}

export function liveSession(
  hosts: RenderedHosts,
  session: Session
): Session | null {
  if (session.kind === 'mark') {
    return liveMark(hosts, session);
  }
  return isCurrent(session.segment) ? session : null;
}

export function focusIndex(session: Session): number {
  if (session.kind === 'mark') {
    return session.index;
  }
  const { start } = session.range;
  return session.segment.analysis.highlights.filter(
    h => wholeRange(h).end <= start
  ).length;
}
