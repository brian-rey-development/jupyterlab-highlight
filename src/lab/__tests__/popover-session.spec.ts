import { describe, expect, it, vi } from 'vitest';
import {
  focusIndex,
  IMarkSession,
  liveSession,
  markSession,
  pendingSession,
  saveSession
} from '../popover-session';
import { RenderedHosts } from '../hosts';
import { ICapture } from '../selection';
import { ISegment, segmentOrNull } from '../segments';
import { fakeAdapter, fakeSource } from './fakes';

const NOTED = '==a==[^hl-1] ==b==\n\n[^hl-1]: first\n';

function fakeActions() {
  return {
    recolor: vi.fn(() => Promise.resolve(true)),
    setNote: vi.fn(() => Promise.resolve(true)),
    recolorWithNote: vi.fn(() => Promise.resolve(true)),
    highlightWithNote: vi.fn(() => Promise.resolve(true))
  };
}

function snapshot(text: string): ISegment {
  const hosts = new RenderedHosts(() => undefined);
  const segment = segmentOrNull(fakeSource(text), hosts);
  if (!segment) {
    throw new Error('expected an analyzable source');
  }
  return segment;
}

function session(text = NOTED, touched = 0): IMarkSession {
  const segment = { ...snapshot(text), touched: [touched] };
  const adapter = fakeAdapter([segment.source]);
  const found = markSession(adapter, segment, 'yellow');
  if (!found) {
    throw new Error('expected a session');
  }
  return found;
}

describe('saveSession for a highlight', () => {
  it('recolors and sets the note in one step against the snapshot', async () => {
    const actions = fakeActions();
    const open = session();
    const saved = await saveSession(actions, open, {
      color: 'green',
      note: 'changed'
    });
    expect(saved).toBe(true);
    expect(actions.recolorWithNote).toHaveBeenCalledTimes(1);
    expect(actions.recolorWithNote).toHaveBeenCalledWith(
      open.adapter,
      open.segment,
      0,
      'green',
      'changed'
    );
    expect(actions.recolor).not.toHaveBeenCalled();
    expect(actions.setNote).not.toHaveBeenCalled();
  });

  it('reports the failure of the single step', async () => {
    const actions = fakeActions();
    actions.recolorWithNote.mockResolvedValue(false);
    const saved = await saveSession(actions, session(), {
      color: 'green',
      note: 'changed'
    });
    expect(saved).toBe(false);
  });

  it('only recolors when the note is unchanged', async () => {
    const actions = fakeActions();
    await saveSession(actions, session(), { color: 'green', note: 'first' });
    expect(actions.recolor).toHaveBeenCalledTimes(1);
    expect(actions.setNote).not.toHaveBeenCalled();
  });

  it('only sets the note when the color is unchanged', async () => {
    const actions = fakeActions();
    await saveSession(actions, session(), { color: 'yellow', note: 'next' });
    expect(actions.setNote).toHaveBeenCalledTimes(1);
    expect(actions.recolor).not.toHaveBeenCalled();
  });

  it('does nothing when nothing changed', async () => {
    const actions = fakeActions();
    const saved = await saveSession(actions, session(), {
      color: 'yellow',
      note: ' first '
    });
    expect(saved).toBe(true);
    expect(Object.values(actions).every(fn => fn.mock.calls.length === 0)).toBe(
      true
    );
  });
});

describe('pending session', () => {
  function capturedWith(segments: ISegment[]): ICapture {
    const adapter = fakeAdapter([]);
    return { adapter, segments, text: 'a', failure: null };
  }

  it('is refused unless exactly one segment has a range', () => {
    const segment = snapshot('==a==');
    expect(pendingSession(capturedWith([segment]))).toBeNull();
    const ranged = { ...segment, range: { start: 0, end: 1 } };
    expect(pendingSession(capturedWith([ranged, ranged]))).toBeNull();
  });

  it('saves a new highlight with its note', async () => {
    const segment = { ...snapshot('plain'), range: { start: 0, end: 5 } };
    const pending = pendingSession(capturedWith([segment]));
    const actions = fakeActions();
    if (!pending) {
      throw new Error('expected a pending session');
    }
    await saveSession(actions, pending, { color: 'green', note: 'why' });
    expect(actions.highlightWithNote).toHaveBeenCalledWith(
      pending.adapter,
      segment,
      segment.range,
      'green',
      'why'
    );
  });
});

describe('liveSession', () => {
  const hosts = new RenderedHosts(() => undefined);

  it('keeps a current session as it is', () => {
    const open = session();
    expect(liveSession(hosts, open)).toEqual(open);
  });

  it('re-resolves a mark session on the changed source', () => {
    const open = session();
    open.segment.source.text = () => `${NOTED}\n\noutro`;
    const live = liveSession(hosts, open);
    expect(live?.segment.text).toBe(`${NOTED}\n\noutro`);
  });

  it('refuses a mark session whose highlight changed', () => {
    const open = session();
    open.segment.source.text = () => NOTED.replace('==a==', '==z==');
    expect(liveSession(hosts, open)).toBeNull();
  });

  it('refuses the second of two equal texts after a highlight was added above', () => {
    const twice = 'one ==foo== two ==foo== three';
    const open = session(twice, 1);
    open.segment.source.text = () => `==new== ${twice}`;
    expect(liveSession(hosts, open)).toBeNull();
  });

  it('keeps the second of two equal texts when only the text after changed', () => {
    const twice = 'one ==foo== two ==foo== three';
    const open = session(twice, 1);
    open.segment.source.text = () => `${twice} and more`;
    const live = liveSession(hosts, open);
    expect(live?.kind === 'mark' && live.index).toBe(1);
  });

  it('refuses a pending session once the source changed', () => {
    const segment = { ...snapshot('plain'), range: { start: 0, end: 5 } };
    const pending = pendingSession({
      adapter: fakeAdapter([segment.source]),
      segments: [segment],
      text: 'plain',
      failure: null
    });
    if (!pending) {
      throw new Error('expected a pending session');
    }
    expect(liveSession(hosts, pending)).toBe(pending);
    segment.source.text = () => 'plain, changed';
    expect(liveSession(hosts, pending)).toBeNull();
  });
});

describe('focusIndex', () => {
  it('is the ordinal of an edited highlight', () => {
    expect(focusIndex(session(NOTED, 1))).toBe(1);
  });

  it('counts the highlights before a new one', () => {
    const base = snapshot('==a== ==b== plain');
    const start = '==a== ==b== plain'.indexOf('plain');
    const segment = { ...base, range: { start, end: start + 5 } };
    const pending = pendingSession({
      adapter: fakeAdapter([segment.source]),
      segments: [segment],
      text: 'plain',
      failure: null
    });
    expect(pending && focusIndex(pending)).toBe(2);
  });
});
