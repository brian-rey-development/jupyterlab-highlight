import { linksOf } from '../links';

describe('linksOf', () => {
  it('lists inline, reference, auto and bare links in order', () => {
    const note =
      'See [docs](https://a.example/x) and [ref][r], <https://b.example>, ' +
      'mail <a@b.c> and https://c.example.\n\n[r]: http://d.example';
    expect(linksOf(note)).toEqual([
      { text: 'docs', url: 'https://a.example/x' },
      { text: 'ref', url: 'http://d.example' },
      { text: 'https://b.example', url: 'https://b.example' },
      { text: 'a@b.c', url: 'mailto:a@b.c' },
      { text: 'https://c.example', url: 'https://c.example' }
    ]);
  });

  it('drops other schemes and relative links', () => {
    const note =
      '[a](javascript:alert(1)) [b](data:text/html,x) [c](/rel) [d](ftp://x)';
    expect(linksOf(note)).toEqual([]);
  });

  it('removes duplicates and keeps at most twenty', () => {
    const same = '[x](https://a.example) '.repeat(5);
    expect(linksOf(same)).toHaveLength(1);
    const many = Array.from(
      { length: 40 },
      (_, i) => `[l${i}](https://a.example/${i})`
    );
    expect(linksOf(many.join(' '))).toHaveLength(20);
  });

  it('returns nothing for notes that are too large or too costly', () => {
    expect(linksOf(`[a](https://a.example) ${'x'.repeat(60_000)}`)).toEqual([]);
    expect(linksOf('a\n=\n'.repeat(12_500))).toEqual([]);
  });

  it('survives hostile input', () => {
    const nested = '['.repeat(2000) + '](https://a.example)';
    expect(Array.isArray(linksOf(nested))).toBe(true);
    expect(linksOf('')).toEqual([]);
  });
});
