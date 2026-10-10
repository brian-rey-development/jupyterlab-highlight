import { analyze, IAnalysis, MAX_ANALYZE_LENGTH, tryAnalyze } from '../core';

const DEFAULT_CAPACITY = 512;
const DEFAULT_MAX_REJECTED = 64;
const DEFAULT_MAX_CHARS = 400_000;
const EMPTY_ANALYSIS = analyze('');

/**
 * Recently used analyses keyed by source text. An analysis costs about 170
 * bytes per source character, so besides the entry count the total source
 * length is bounded too. Texts that failed to analyze are remembered in a
 * small separate set, so a hostile source is not parsed again on every
 * render, panel refresh or listing.
 */
export class AnalysisCache {
  private readonly _entries = new Map<string, IAnalysis>();
  private readonly _rejected = new Set<string>();
  private _chars = 0;

  constructor(
    private readonly _capacity = DEFAULT_CAPACITY,
    private readonly _maxChars = DEFAULT_MAX_CHARS,
    private readonly _maxRejected = DEFAULT_MAX_REJECTED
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
    if (this._rejected.has(text)) {
      return null;
    }
    const fresh = tryAnalyze(text);
    if (fresh) {
      this._store(text, fresh);
    } else {
      this._reject(text);
    }
    return fresh;
  }

  private _reject(text: string): void {
    if (text.length > MAX_ANALYZE_LENGTH) {
      return;
    }
    this._rejected.add(text);
    if (this._rejected.size > this._maxRejected) {
      const [oldest] = this._rejected;
      this._rejected.delete(oldest);
    }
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
