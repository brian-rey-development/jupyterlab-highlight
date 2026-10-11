import type { Nodes, Root, Text } from 'mdast';
import type { ICharSpan } from './charmap';
import type { IRange } from './range';

export interface INoteLink {
  /** Label exactly as written in the reference, without `[^` and `]`. */
  readonly label: string;
  /** Normalized label used to match the definition. */
  readonly identifier: string;
  /** Source range of the `[^label]` reference. */
  readonly ref: IRange;
}

export interface INoteDefinition {
  readonly label: string;
  readonly identifier: string;
  /** Source range of the whole `[^label]: ...` definition. */
  readonly range: IRange;
  /** Note body as markdown, with continuation indentation removed. */
  readonly markdown: string;
}

export interface IHighlight {
  /** Position of the highlight in document order, starting at 0. */
  readonly index: number;
  /** Explicit color name, or null when written as `==text==`. */
  readonly color: string | null;
  /** Opening marker including the optional `name:` prefix. */
  readonly open: IRange;
  readonly close: IRange;
  readonly content: IRange;
  readonly note: INoteLink | null;
  /** Index into `IAnalysis.containers`. */
  readonly container: number;
  /** Visible text of the content with whitespace collapsed. */
  readonly text: string;
}

/** A block whose inline content can carry highlights. */
export interface IContainer {
  readonly index: number;
  readonly range: IRange;
  readonly node: Nodes;
  /** Identifier of the enclosing footnote definition, if any. */
  readonly definition: string | null;
}

export type VisibleToken =
  | {
      readonly kind: 'char';
      readonly char: string;
      readonly start: number;
      readonly end: number;
      readonly container: number | null;
    }
  | {
      readonly kind: 'opaque';
      readonly start: number;
      readonly end: number;
      readonly container: number | null;
    }
  | {
      /** Text of a raw HTML block: rendered, but never selectable here. */
      readonly kind: 'foreign';
      readonly char: string;
      readonly start: number;
      readonly end: number;
      readonly container: null;
    };

export interface IAnalysis {
  readonly source: string;
  readonly tree: Root;
  readonly highlights: readonly IHighlight[];
  readonly definitions: ReadonlyMap<string, INoteDefinition>;
  /** Definitions that nothing references, whatever their label. */
  readonly orphans: readonly INoteDefinition[];
  readonly containers: readonly IContainer[];
  /** Rendered text in document order, mapped back to the source. */
  readonly visible: readonly VisibleToken[];
  /** Ranges that must stay whole, such as code spans, math, HTML and images. */
  readonly atoms: readonly IRange[];
  /** Math ranges as JupyterLab sees them. */
  readonly math: readonly IRange[];
  /** 1 for every source offset that belongs to highlight syntax. */
  readonly hidden: Uint8Array;
  readonly spans: ReadonlyMap<Text, readonly ICharSpan[]>;
  /** Number of references (from anywhere) per note identifier. */
  readonly referenceCounts: ReadonlyMap<string, number>;
  /** Source range of every reference, per note identifier. */
  readonly referenceSites: ReadonlyMap<string, readonly IRange[]>;
}
