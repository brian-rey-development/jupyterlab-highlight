import { describe, expect, it } from 'vitest';
import { placeBox } from '../dom';

const VIEWPORT = { left: 0, top: 0, width: 800, height: 600 };
const SIZE = { left: 0, top: 0, width: 300, height: 200 };

describe('placeBox', () => {
  it('opens below the anchor when there is room', () => {
    const anchor = { left: 100, top: 100, width: 50, height: 20 };
    expect(placeBox(anchor, SIZE, VIEWPORT)).toEqual({ left: 100, top: 126 });
  });

  it('flips above the anchor near the bottom edge', () => {
    const anchor = { left: 100, top: 560, width: 50, height: 20 };
    expect(placeBox(anchor, SIZE, VIEWPORT).top).toBe(354);
  });

  it('keeps the box inside the right edge', () => {
    const anchor = { left: 790, top: 100, width: 5, height: 20 };
    expect(placeBox(anchor, SIZE, VIEWPORT).left).toBe(492);
  });

  it('stays inside when the viewport is smaller than the box', () => {
    const tiny = { left: 0, top: 0, width: 100, height: 100 };
    expect(placeBox(SIZE, SIZE, tiny)).toEqual({ left: 8, top: 8 });
  });
});
