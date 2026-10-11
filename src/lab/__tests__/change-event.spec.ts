import { describe, expect, it } from 'vitest';
import { analyze } from '../../core';
import { publicChanges } from '../change-event';

const AFTER = analyze('==a==[^hl-1]\n\n[^hl-1]: my note\n');

const added = { kind: 'added', text: 'a', color: null, note: null } as const;
const noteSet = {
  kind: 'note-set',
  text: 'a',
  color: null,
  note: 'hl-1'
} as const;

describe('publicChanges', () => {
  it('folds a creation and its note into one event', () => {
    const events = publicChanges([added, noteSet], 'x.md', 'yellow', AFTER);
    expect(events).toEqual([
      {
        kind: 'added',
        path: 'x.md',
        text: 'a',
        color: 'yellow',
        note: 'my note'
      }
    ]);
  });

  it('folds a recolor and its note the same way', () => {
    const recolored = { ...added, kind: 'recolored', color: 'green' } as const;
    const events = publicChanges([recolored, noteSet], 'x.md', 'yellow', AFTER);
    expect(events).toEqual([
      {
        kind: 'recolored',
        path: 'x.md',
        text: 'a',
        color: 'green',
        note: 'my note'
      }
    ]);
  });

  it('keeps a note change of another highlight separate', () => {
    const other = { ...noteSet, text: 'b' } as const;
    expect(publicChanges([added, other], 'x.md', 'yellow', AFTER)).toHaveLength(
      2
    );
  });

  it('reports a lone note change as it is', () => {
    const events = publicChanges([noteSet], 'x.md', 'yellow', AFTER);
    expect(events.map(e => e.kind)).toEqual(['note-set']);
    expect(events[0].note).toBe('my note');
  });
});
