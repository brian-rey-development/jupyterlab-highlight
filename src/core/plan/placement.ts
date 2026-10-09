import type { Nodes } from 'mdast';
import type { IAnalysis, IContainer } from '../model';
import { IRange } from '../range';
import { childrenOf, isPhrasingParent, nodeRange } from '../tree';

const WHITESPACE = /\s/;

interface INormalized {
  readonly range: IRange;
  /** Phrasing parents from the container down to the one holding `range`. */
  readonly path: readonly Nodes[];
}

export function contentRange(node: Nodes): IRange {
  const children = childrenOf(node);
  if (children.length === 0) {
    return nodeRange(node);
  }
  return {
    start: nodeRange(children[0]).start,
    end: nodeRange(children[children.length - 1]).end
  };
}

function strictlyInside(outer: IRange, offset: number): boolean {
  return outer.start < offset && offset < outer.end;
}

function isLowSurrogate(source: string, offset: number): boolean {
  const code = source.charCodeAt(offset);
  return code >= 0xdc00 && code <= 0xdfff;
}

/** Never put a boundary between the two halves of a surrogate pair. */
function snapToCodePoints(source: string, target: IRange): IRange {
  const start = isLowSurrogate(source, target.start)
    ? target.start - 1
    : target.start;
  const end = isLowSurrogate(source, target.end) ? target.end + 1 : target.end;
  return { start, end };
}

function expandAtoms(atoms: readonly IRange[], target: IRange): IRange {
  let { start, end } = target;
  for (const atom of atoms) {
    start = strictlyInside(atom, start) ? atom.start : start;
    end = strictlyInside(atom, end) ? atom.end : end;
  }
  return { start, end };
}

function normalizeIn(node: Nodes, target: IRange, path: Nodes[]): INormalized {
  let { start, end } = target;
  for (const child of childrenOf(node)) {
    if (child.type === 'text') {
      continue;
    }
    const span = nodeRange(child);
    const startInside = strictlyInside(span, start);
    const endInside = strictlyInside(span, end);
    if (startInside && endInside && isPhrasingParent(child)) {
      return normalizeIn(child, { start, end }, [...path, child]);
    }
    start = startInside ? span.start : start;
    end = endInside ? span.end : end;
  }
  return { range: { start, end }, path };
}

/**
 * Smallest range around `target` whose ends sit at the same nesting level,
 * so markers never cut through emphasis, links, code or math.
 */
export function normalize(
  analysis: IAnalysis,
  container: IContainer,
  target: IRange
): INormalized {
  const expanded = expandAtoms(
    analysis.atoms,
    snapToCodePoints(analysis.source, target)
  );
  return normalizeIn(container.node, expanded, [container.node]);
}

/** The same range lifted out of every inline parent it fills completely. */
export function outerVariants(normalized: INormalized): IRange[] {
  const variants: IRange[] = [];
  let current = normalized.range;
  for (let depth = normalized.path.length - 1; depth > 0; depth -= 1) {
    const parent = normalized.path[depth];
    const inner = contentRange(parent);
    if (current.start !== inner.start || current.end !== inner.end) {
      break;
    }
    current = nodeRange(parent);
    variants.push(current);
  }
  return variants;
}

/** Grow `target` to whitespace boundaries inside the container. */
export function expandToWords(
  source: string,
  bounds: IRange,
  target: IRange
): IRange {
  let { start, end } = target;
  while (start > bounds.start && !WHITESPACE.test(source[start - 1])) {
    start -= 1;
  }
  while (end < bounds.end && !WHITESPACE.test(source[end])) {
    end += 1;
  }
  return { start, end };
}

function unique(ranges: readonly IRange[]): IRange[] {
  const seen = new Set<string>();
  return ranges.filter(r => {
    const id = `${r.start}:${r.end}`;
    const fresh = !seen.has(id) && r.end > r.start;
    seen.add(id);
    return fresh;
  });
}

/**
 * Marker positions to try, in order of preference. The first one that
 * passes verification wins. They are the exact selection, the selection
 * lifted out of formatting it fully covers, then both again widened to
 * whole words for intraword cases where flanking rules forbid a marker.
 */
export function candidatePlacements(
  analysis: IAnalysis,
  container: IContainer,
  target: IRange
): IRange[] {
  const exact = normalize(analysis, container, target);
  const bounds = contentRange(container.node);
  const widened = expandToWords(analysis.source, bounds, exact.range);
  const words = normalize(analysis, container, widened);
  return unique([
    exact.range,
    ...outerVariants(exact),
    words.range,
    ...outerVariants(words)
  ]);
}
