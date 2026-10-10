export interface IRange {
  readonly start: number;
  readonly end: number;
}

export function containsRange(outer: IRange, inner: IRange): boolean {
  return inner.start >= outer.start && inner.end <= outer.end;
}

export function overlaps(a: IRange, b: IRange): boolean {
  return a.start < b.end && b.start < a.end;
}
