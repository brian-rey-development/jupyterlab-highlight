export const MASK_ON = 1;
export const MASK_OFF = 0;

export function fillRange(
  mask: Uint8Array | Int32Array,
  span: { readonly start: number; readonly end: number },
  value: number
): void {
  mask.fill(value, span.start, Math.min(span.end, mask.length));
}
