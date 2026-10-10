import { describe, expect, it } from 'vitest';
import { offsetIn } from '../segments';
import { fakeSource } from './fakes';

const FRONT_MATTER = '---\na: 1\n---\n';

describe('offsetIn', () => {
  it('requires a cell to match what was rendered exactly', () => {
    const cell = fakeSource('x', 0, true);
    expect(offsetIn(cell, '==x==', '==x==')).toBe(0);
    expect(offsetIn(cell, '==x== more', '==x==')).toBeNull();
  });

  it('finds where the rendered part starts inside a file', () => {
    const file = fakeSource('x');
    expect(offsetIn(file, `${FRONT_MATTER}==x==`, '==x==')).toBe(
      FRONT_MATTER.length
    );
    expect(offsetIn(file, 'something else', '==x==')).toBeNull();
  });
});
