export interface IRange {
  readonly start: number;
  readonly end: number;
}

export function range(start: number, end: number): IRange {
  return { start, end };
}

export function containsOffset(outer: IRange, offset: number): boolean {
  return offset >= outer.start && offset < outer.end;
}

export function containsRange(outer: IRange, inner: IRange): boolean {
  return inner.start >= outer.start && inner.end <= outer.end;
}

export function overlaps(a: IRange, b: IRange): boolean {
  return a.start < b.end && b.start < a.end;
}

export function intersect(a: IRange, b: IRange): IRange | null {
  const start = Math.max(a.start, b.start);
  const end = Math.min(a.end, b.end);
  return start < end ? { start, end } : null;
}

export function isEmpty(r: IRange): boolean {
  return r.end <= r.start;
}
