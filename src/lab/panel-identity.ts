import type { ISegment } from './segments';

interface IHighlightShape {
  readonly text: string;
  readonly noteId: string | null;
  readonly key: string;
}

interface ISourceShape {
  readonly index: number;
  readonly text: string;
  readonly highlights: readonly IHighlightShape[];
}

const SOURCE_TEXT_SCORE = 3;
const SOURCE_INDEX_SCORE = 1;
const HIGHLIGHT_TEXT_SCORE = 2;
const HIGHLIGHT_NOTE_SCORE = 1;
const MAX_ALIGN_CELLS = 4_000_000;

/**
 * Best order preserving pairing of two sequences, as next index to previous
 * index. Weights decide between equal choices, so repeated texts keep the
 * pairing that also agrees on the extra evidence.
 */
export function alignSequences<A, B>(
  previous: readonly A[],
  next: readonly B[],
  score: (a: A, b: B) => number
): Map<number, number> {
  const width = next.length + 1;
  const table = new Int32Array((previous.length + 1) * width);
  for (let i = previous.length - 1; i >= 0; i--) {
    for (let j = next.length - 1; j >= 0; j--) {
      const paired = score(previous[i], next[j]);
      const diagonal = paired > 0 ? paired + table[(i + 1) * width + j + 1] : 0;
      const skip = Math.max(
        table[(i + 1) * width + j],
        table[i * width + j + 1]
      );
      table[i * width + j] = Math.max(diagonal, skip);
    }
  }
  return trace({ previous, next, score, table });
}

interface ITrace<A, B> {
  readonly previous: readonly A[];
  readonly next: readonly B[];
  readonly score: (a: A, b: B) => number;
  readonly table: Int32Array;
}

function trace<A, B>(input: ITrace<A, B>): Map<number, number> {
  const { previous, next, score, table } = input;
  const width = next.length + 1;
  const pairs = new Map<number, number>();
  let i = 0;
  let j = 0;
  while (i < previous.length && j < next.length) {
    const paired = score(previous[i], next[j]);
    const diagonal = paired + table[(i + 1) * width + j + 1];
    if (paired > 0 && table[i * width + j] === diagonal) {
      pairs.set(j++, i++);
    } else if (table[i * width + j] === table[(i + 1) * width + j]) {
      i++;
    } else {
      j++;
    }
  }
  return pairs;
}

function positional<A, B>(
  previous: readonly A[],
  next: readonly B[],
  score: (a: A, b: B) => number
): Map<number, number> {
  const pairs = new Map<number, number>();
  next.forEach((item, j) => {
    if (j < previous.length && score(previous[j], item) > 0) {
      pairs.set(j, j);
    }
  });
  return pairs;
}

function align<A, B>(
  previous: readonly A[],
  next: readonly B[],
  score: (a: A, b: B) => number
): Map<number, number> {
  const small = previous.length * next.length <= MAX_ALIGN_CELLS;
  return small
    ? alignSequences(previous, next, score)
    : positional(previous, next, score);
}

function highlightScore(
  a: Pick<IHighlightShape, 'text' | 'noteId'>,
  b: Pick<IHighlightShape, 'text' | 'noteId'>
): number {
  if (a.text !== b.text) {
    return 0;
  }
  return (
    HIGHLIGHT_TEXT_SCORE + (a.noteId === b.noteId ? HIGHLIGHT_NOTE_SCORE : 0)
  );
}

function sourceScore(a: ISourceShape, b: ISourceShape): number {
  if (a.text === b.text) {
    return SOURCE_TEXT_SCORE;
  }
  return a.index === b.index ? SOURCE_INDEX_SCORE : 0;
}

/**
 * Gives every highlight of the panel a key that survives refreshes, so an
 * open editor keeps its place when highlights appear or disappear above it
 * or when a cell is inserted. A highlight is the same one as before when it
 * sits in the same source and has the same text, repeated texts are told
 * apart by their order and by the note they point to.
 */
export class RowKeys {
  private _previous: readonly ISourceShape[] = [];
  private _counter = 0;

  reset(): void {
    this._previous = [];
  }

  assign(segments: readonly ISegment[]): string[][] {
    const next = segments.map(segment => this._shapeOf(segment));
    const paired = align(this._previous, next, sourceScore);
    const keyed = next.map((source, j) =>
      this._keyed(source, this._previous[paired.get(j) ?? -1])
    );
    this._previous = keyed;
    return keyed.map(source => source.highlights.map(h => h.key));
  }

  private _shapeOf(segment: ISegment): ISourceShape {
    const { source, text, analysis } = segment;
    const highlights = analysis.highlights.map(h => ({
      text: h.text,
      noteId: h.note?.identifier ?? null,
      key: ''
    }));
    return { index: source.index, text, highlights };
  }

  private _keyed(
    source: ISourceShape,
    before: ISourceShape | undefined
  ): ISourceShape {
    const known = before?.highlights ?? [];
    const pairs = align(known, source.highlights, highlightScore);
    const highlights = source.highlights.map((h, j) => {
      const match = known[pairs.get(j) ?? -1];
      return { ...h, key: match?.key ?? this._fresh() };
    });
    return { ...source, highlights };
  }

  private _fresh(): string {
    this._counter += 1;
    return `h${this._counter}`;
  }
}
