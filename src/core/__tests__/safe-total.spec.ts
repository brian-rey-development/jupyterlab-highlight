import { tryAnalyze } from '../safe';

vi.mock('../analyze', () => ({
  analyze: () => {
    throw new TypeError('boom');
  }
}));

describe('tryAnalyze totality', () => {
  it('answers null for any failure, not only stack overflows', () => {
    expect(tryAnalyze('a ==b==')).toBeNull();
  });
});
