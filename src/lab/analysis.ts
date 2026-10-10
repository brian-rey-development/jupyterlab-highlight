import { analyze, IAnalysis, tryAnalyze } from '../core';

const DEFAULT_CAPACITY = 32;
const DEFAULT_MAX_CHARS = 400_000;
const EMPTY_ANALYSIS = analyze('');

/**
 * Recently used analyses keyed by source text. An analysis costs about 170
 * bytes per source character, so besides the entry count the total source
 * length is bounded too.
 */
export class AnalysisCache {
  private readonly _entries = new Map<string, IAnalysis>();
  private _chars = 0;

  constructor(
    private readonly _capacity = DEFAULT_CAPACITY,
    private readonly _maxChars = DEFAULT_MAX_CHARS
  ) {}

  get size(): number {
    return this._entries.size;
  }

  get(text: string): IAnalysis | null {
    const known = this._entries.get(text);
    if (known) {
      this._entries.delete(text);
      this._entries.set(text, known);
      return known;
    }
    const fresh = tryAnalyze(text);
    if (fresh) {
      this._store(text, fresh);
    }
    return fresh;
  }

  private _store(text: string, analysis: IAnalysis): void {
    this._entries.set(text, analysis);
    this._chars += text.length;
    for (const oldest of this._entries.keys()) {
      if (
        this._entries.size <= this._capacity &&
        this._chars <= this._maxChars
      ) {
        return;
      }
      if (oldest === text) {
        return;
      }
      this._chars -= oldest.length;
      this._entries.delete(oldest);
    }
  }
}

const shared = new AnalysisCache();

export function tryAnalysisFor(text: string): IAnalysis | null {
  return shared.get(text);
}

export function analysisFor(text: string): IAnalysis {
  return shared.get(text) ?? EMPTY_ANALYSIS;
}
