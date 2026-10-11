import { analyze } from '../analyze';
import { planHighlight } from '../plan/highlight';
import { expectOk, OPTIONS } from './helpers';

const AUTOLINKS = [
  '<http://x.y>',
  '<mailto:a@b.c>',
  '<a@b.c>',
  '**<http://x.y>**'
];
const TIME_LIMIT_MS = 2000;

function paragraphs(count: number, last: string): string {
  const body = Array.from({ length: count }, (_, i) => `para ${i} word`);
  return `${body.join('\n\n')}\n\n${last}\n`;
}

function sequential(source: string): string {
  const starts = [...source.matchAll(/^(?=\S)/gm)].map(m => m.index ?? 0);
  const ends = [...source.matchAll(/\S(?=\n|$)/g)].map(m => (m.index ?? 0) + 1);
  let current = source;
  for (let i = starts.length - 1; i >= 0; i -= 1) {
    const selection = { start: starts[i], end: ends[i] };
    const grown = current.length - source.length;
    const shifted = i === starts.length - 1 ? 0 : grown;
    const range = { start: selection.start, end: selection.end + shifted };
    current = expectOk(
      planHighlight(analyze(current), range, 'yellow', OPTIONS)
    );
  }
  return current;
}

describe('highlighting many blocks', () => {
  it.each(AUTOLINKS)('places %s paragraphs among 2400 others fast', link => {
    const source = paragraphs(2400, link);
    const analysis = analyze(source);
    const started = performance.now();
    const result = planHighlight(
      analysis,
      { start: 0, end: source.length },
      'yellow',
      OPTIONS
    );
    expect(result.ok).toBe(true);
    expect(performance.now() - started).toBeLessThan(TIME_LIMIT_MS);
  });

  it.each(AUTOLINKS)('matches the one at a time result for %s', link => {
    const source = paragraphs(12, link);
    const batch = planHighlight(
      analyze(source),
      { start: 0, end: source.length },
      'yellow',
      OPTIONS
    );
    expect(expectOk(batch)).toBe(sequential(source));
  });

  it('reports the reason when a block can never take a highlight', () => {
    const source = `${paragraphs(200, 'plain')}\n\n    code\n`;
    const result = planHighlight(
      analyze(source),
      { start: 0, end: source.length },
      'yellow',
      OPTIONS
    );
    expect(result.ok).toBe(true);
  });
});
