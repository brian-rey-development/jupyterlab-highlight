import { ISignal, Signal } from '@lumino/signaling';
import { IAnalysis, IHighlight, overlaps, wholeRange } from '../core';
import { analysisFor } from './analysis';
import { Classes, RENDERED_SELECTOR } from './constants';

export interface IRenderedState {
  readonly source: string;
  readonly marks: readonly HTMLElement[];
  /** Analysis of `source`, recomputed through the shared cache on demand. */
  analysis(): IAnalysis;
}

export type Decorator = (host: HTMLElement, state: IRenderedState) => void;

const WHITESPACE = /\s+/g;

function collapsed(text: string | null): string {
  return (text ?? '').replace(WHITESPACE, ' ').trim();
}

function ownMarks(host: HTMLElement): HTMLElement[] {
  const all = Array.from(
    host.querySelectorAll<HTMLElement>(`mark.${Classes.mark}`)
  );
  return all.filter(mark => mark.closest(RENDERED_SELECTOR) === host);
}

function matchesHighlight(
  analysis: IAnalysis,
  highlight: IHighlight,
  mark: HTMLElement
): boolean {
  const holdsMath = analysis.math.some(m => overlaps(m, wholeRange(highlight)));
  return holdsMath || collapsed(mark.textContent) === highlight.text;
}

/**
 * Marks that really come from `analysis`. Shared content can carry forged
 * `<mark class="jp-hl">` elements, which would shift every index, so any
 * mismatch makes the whole host non interactive.
 */
function verifiedMarks(
  host: HTMLElement,
  analysis: IAnalysis | null
): HTMLElement[] {
  const marks = ownMarks(host);
  const { highlights } = analysis ?? { highlights: [] };
  const genuine =
    analysis !== null &&
    marks.length === highlights.length &&
    marks.every((mark, i) => matchesHighlight(analysis, highlights[i], mark));
  return genuine ? marks : [];
}

export class RenderedHosts {
  private readonly _states = new WeakMap<HTMLElement, IRenderedState>();
  private readonly _rendered = new Signal<this, HTMLElement>(this);

  constructor(private readonly _decorate: Decorator) {}

  get rendered(): ISignal<this, HTMLElement> {
    return this._rendered;
  }

  get(host: HTMLElement): IRenderedState | undefined {
    return this._states.get(host);
  }

  /** The analysis is only used to verify the marks, it is not kept. */
  record(host: HTMLElement, source: string, analysis: IAnalysis | null): void {
    const state = {
      source,
      marks: verifiedMarks(host, analysis),
      analysis: () => analysisFor(source)
    };
    this._states.set(host, state);
    if (state.marks.length > 0) {
      this._decorate(host, state);
    }
    this._rendered.emit(host);
  }
}
