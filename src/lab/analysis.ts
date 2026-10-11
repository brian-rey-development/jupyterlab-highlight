import { analyze, IAnalysis, MAX_ANALYZE_LENGTH, tryAnalyze } from '../core';
import { BoundedCache } from './bounded-cache';
import { EXTENSION_ID } from './constants';

const DEFAULT_CAPACITY = 512;
const DEFAULT_MAX_REJECTED = 64;
const DEFAULT_MAX_CHARS = 400_000;
const EMPTY_ANALYSIS = analyze('');

/**
 * Recently used analyses keyed by source text. An analysis costs about 170
 * bytes per source character, so besides the entry count the total source
 * length is bounded too. Texts that failed to analyze, by size or by an
 * unexpected error, are remembered in a small separate set, so a hostile
 * source is not parsed again on every render, panel refresh or listing.
 */
export class AnalysisCache {
  private readonly _entries: BoundedCache<string, IAnalysis>;
  private readonly _rejected = new Set<string>();

  constructor(
    capacity = DEFAULT_CAPACITY,
    maxChars = DEFAULT_MAX_CHARS,
    private readonly _maxRejected = DEFAULT_MAX_REJECTED
  ) {
    this._entries = new BoundedCache({
      maxEntries: capacity,
      maxCost: maxChars,
      cost: text => text.length
    });
  }

  get size(): number {
    return this._entries.size;
  }

  /** Null when the text is too large, too dense or crashed the analysis. */
  get(text: string): IAnalysis | null {
    const known = this._entries.get(text);
    if (known) {
      return known;
    }
    if (this._rejected.has(text)) {
      return null;
    }
    const fresh = this._analyze(text);
    if (fresh) {
      this._entries.set(text, fresh);
    }
    return fresh;
  }

  /** Like `get`, with an empty analysis for a text that cannot be analyzed. */
  getOrEmpty(text: string): IAnalysis {
    return this.get(text) ?? EMPTY_ANALYSIS;
  }

  clear(): void {
    this._entries.clear();
    this._rejected.clear();
  }

  private _analyze(text: string): IAnalysis | null {
    try {
      const fresh = tryAnalyze(text);
      if (!fresh) {
        this._reject(text, text.length <= MAX_ANALYZE_LENGTH);
      }
      return fresh;
    } catch (error) {
      console.error(`${EXTENSION_ID}: analyzing a source failed.`, error);
      this._reject(text, true);
      return null;
    }
  }

  private _reject(text: string, remember: boolean): void {
    if (!remember) {
      return;
    }
    this._rejected.add(text);
    if (this._rejected.size > this._maxRejected) {
      const [oldest] = this._rejected;
      this._rejected.delete(oldest);
    }
  }
}
