import {
  classify,
  codePointAt,
  codePointBefore,
  READINGS,
  Reading
} from './charclass';
import { delimiter, IDelimiter, IRun, processEmphasis } from './emphasis';
import { MASK_ON } from './mask';
import type { IAnalysis } from './model';
import { collectScopes, scopeFinder } from './scopes';

const DELIMITERS = new Set(['*', '_', '~']);

function atomMask(analysis: IAnalysis): Uint8Array {
  const mask = new Uint8Array(analysis.source.length);
  for (const atom of analysis.atoms) {
    mask.fill(MASK_ON, atom.start, Math.min(atom.end, mask.length));
  }
  return mask;
}

function isRunChar(
  analysis: IAnalysis,
  offset: number,
  atoms: Uint8Array
): boolean {
  const source = analysis.source;
  return (
    DELIMITERS.has(source[offset]) &&
    source[offset - 1] !== '\\' &&
    analysis.hidden[offset] !== MASK_ON &&
    atoms[offset] !== MASK_ON
  );
}

function runEnd(analysis: IAnalysis, start: number, atoms: Uint8Array): number {
  let end = start + 1;
  while (
    analysis.source[end] === analysis.source[start] &&
    isRunChar(analysis, end, atoms)
  ) {
    end += 1;
  }
  return end;
}

function collectRuns(analysis: IAnalysis): IRun[] {
  const atoms = atomMask(analysis);
  const scopeAt = scopeFinder(collectScopes(analysis.tree));
  const source = analysis.source;
  const runs: IRun[] = [];
  for (let at = 0; at < source.length; at += 1) {
    if (isRunChar(analysis, at, atoms)) {
      const end = runEnd(analysis, at, atoms);
      runs.push({
        char: source[at],
        length: end - at,
        scope: scopeAt(at),
        before: classify(codePointBefore(source, at)),
        after: classify(codePointAt(source, end))
      });
      at = end - 1;
    }
  }
  return runs;
}

function pairingsFor(runs: readonly IRun[], reading: Reading): string {
  const scopes = new Map<number, IDelimiter[]>();
  runs.forEach((run, i) => {
    if (run.scope < 0) {
      return;
    }
    const stack = scopes.get(run.scope) ?? [];
    stack.push(delimiter(run, i, reading));
    scopes.set(run.scope, stack);
  });
  return [...scopes.values()].flatMap(processEmphasis).sort().join(',');
}

/**
 * Every emphasis delimiter run (character and length) and how runs pair
 * up under every reading of the characters parsers disagree on. Equal
 * signatures before and after an edit prove that bold, italic and
 * strikethrough parse the same in all of those parsers.
 */
export function delimiterRunSignature(analysis: IAnalysis): string {
  const runs = collectRuns(analysis);
  const shape = runs.map(r => `${r.char}${r.length}`).join(' ');
  const pairings = READINGS.map(reading => pairingsFor(runs, reading));
  return `${shape}|${pairings.join('|')}`;
}
