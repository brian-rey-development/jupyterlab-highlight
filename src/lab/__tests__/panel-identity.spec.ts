import { describe, expect, it } from 'vitest';
import { alignSequences, RowKeys } from '../panel-identity';
import { RenderedHosts } from '../hosts';
import { textSegment } from '../segments';
import { fakeSource } from './fakes';

const hosts = new RenderedHosts(() => undefined);

function keysFor(keys: RowKeys, texts: string[]): string[][] {
  const segments = texts.map((text, i) =>
    textSegment(fakeSource(text, i, true), hosts)
  );
  return keys.assign(segments);
}

describe('alignSequences', () => {
  const same = (a: string, b: string): number => (a === b ? 1 : 0);

  it('pairs equal items in order and skips the rest', () => {
    const pairs = alignSequences(['a', 'b', 'c'], ['x', 'a', 'c'], same);
    expect([...pairs]).toEqual([
      [1, 0],
      [2, 2]
    ]);
  });

  it('prefers the pairing with the higher score among equal texts', () => {
    const score = (a: string[], b: string[]): number =>
      a[0] === b[0] ? 1 + Number(a[1] === b[1]) : 0;
    const pairs = alignSequences(
      [
        ['f', '1'],
        ['f', '2']
      ],
      [['f', '2']],
      score
    );
    expect([...pairs]).toEqual([[0, 1]]);
  });

  it('handles empty sides', () => {
    expect(alignSequences([], ['a'], same).size).toBe(0);
    expect(alignSequences(['a'], [], same).size).toBe(0);
  });
});

describe('RowKeys', () => {
  it('gives distinct keys within a source and repeats them on a refresh', () => {
    const keys = new RowKeys();
    const first = keysFor(keys, ['==a== ==b== ==a==']);
    expect(new Set(first[0]).size).toBe(3);
    expect(keysFor(keys, ['==a== ==b== ==a==']).flat()).toEqual(first.flat());
  });

  it('keeps the key of the second foo when a highlight is added above', () => {
    const keys = new RowKeys();
    const [before] = keysFor(keys, ['one ==foo== two ==foo== three']);
    const [after] = keysFor(keys, ['==new== one ==foo== two ==foo== three']);
    expect(after.slice(1)).toEqual(before);
    expect(after[0]).not.toBe(before[0]);
  });

  it('keeps the keys below when a highlight above is removed', () => {
    const keys = new RowKeys();
    const [before] = keysFor(keys, ['==a== ==b== ==c==']);
    const [after] = keysFor(keys, ['a ==b== ==c==']);
    expect(after).toEqual(before.slice(1));
  });

  it('drops the key of the removed highlight and never reuses it', () => {
    const keys = new RowKeys();
    const [before] = keysFor(keys, ['==a== ==b==']);
    const [gone] = keysFor(keys, ['==a== b']);
    expect(gone).toEqual([before[0]]);
    const [again] = keysFor(keys, ['==a== ==b==']);
    expect(again[1]).not.toBe(before[1]);
  });

  it('tells repeated texts apart by the note they point to', () => {
    const keys = new RowKeys();
    const note = (id: string): string => `==foo==[^${id}]`;
    const defs = '\n\n[^hl-1]: x\n\n[^hl-2]: y\n';
    const [before] = keysFor(keys, [`${note('hl-1')} ${note('hl-2')}${defs}`]);
    const [after] = keysFor(keys, [`${note('hl-2')}${defs}`]);
    expect(after).toEqual([before[1]]);
  });

  it('keeps keys when a cell is inserted above', () => {
    const keys = new RowKeys();
    const [, second] = keysFor(keys, ['==a==', '==b==']);
    const next = keysFor(keys, ['==new==', '==a==', '==b==']);
    expect(next[2]).toEqual(second);
  });

  it('follows an edited source by its position', () => {
    const keys = new RowKeys();
    const [before] = keysFor(keys, ['==a== ==b==']);
    const [after] = keysFor(keys, ['intro ==a== ==b==']);
    expect(after).toEqual(before);
  });

  it('starts over after a reset', () => {
    const keys = new RowKeys();
    const [before] = keysFor(keys, ['==a==']);
    keys.reset();
    expect(keysFor(keys, ['==a=='])[0]).not.toEqual(before);
  });
});
