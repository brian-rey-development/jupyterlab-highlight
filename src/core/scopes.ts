import type { Nodes } from 'mdast';
import type { IRange } from './range';
import { childrenOf, isContainer, nodeRange } from './tree';

const SCOPE_TYPES = new Set(['link', 'linkReference']);

/** Containers and links in document order, outer before inner. */
export function collectScopes(root: Nodes): IRange[] {
  const scopes: IRange[] = [];
  const stack: Nodes[] = [root];
  for (let node = stack.pop(); node; node = stack.pop()) {
    if (isContainer(node) || SCOPE_TYPES.has(node.type)) {
      scopes.push(nodeRange(node));
    }
    const children = childrenOf(node);
    for (let i = children.length - 1; i >= 0; i -= 1) {
      stack.push(children[i]);
    }
  }
  return scopes;
}

/**
 * Index of the innermost scope holding an offset, or -1. Scopes nest like
 * the tree they come from, so a stack answers ascending queries in
 * amortized constant time. Queries must not go backwards.
 */
export function scopeFinder(
  scopes: readonly IRange[]
): (offset: number) => number {
  const open: number[] = [];
  let next = 0;
  return offset => {
    while (next < scopes.length && scopes[next].start <= offset) {
      open.push(next);
      next += 1;
    }
    while (open.length > 0 && scopes[open[open.length - 1]].end <= offset) {
      open.pop();
    }
    return open.length > 0 ? open[open.length - 1] : -1;
  };
}
