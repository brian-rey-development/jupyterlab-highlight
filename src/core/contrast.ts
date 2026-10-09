export interface IRgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB =
  /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i;
const CHANNEL_MAX = 255;
const SHORT_HEX_LENGTHS = new Set([3, 4]);
const LINEAR_THRESHOLD = 0.03928;
const LINEAR_SCALE = 12.92;
const GAMMA_OFFSET = 0.055;
const GAMMA_SCALE = 1.055;
const GAMMA = 2.4;
const LUMINANCE_WEIGHTS = [0.2126, 0.7152, 0.0722] as const;
const CONTRAST_OFFSET = 0.05;
const HEX_RADIX = 16;

function parseHex(digits: string): IRgba {
  const full = SHORT_HEX_LENGTHS.has(digits.length)
    ? Array.from(digits, d => d + d).join('')
    : digits;
  const channel = (i: number) =>
    parseInt(full.slice(i * 2, i * 2 + 2), HEX_RADIX);
  const alpha = full.length === 8 ? channel(3) / CHANNEL_MAX : 1;
  return { r: channel(0), g: channel(1), b: channel(2), a: alpha };
}

/** Parse `#rgb[a]`, `#rrggbb[aa]`, `rgb()` or `rgba()`; null otherwise. */
export function parseColor(value: string): IRgba | null {
  const hex = HEX.exec(value.trim());
  if (hex) {
    return parseHex(hex[1]);
  }
  const rgb = RGB.exec(value.trim());
  if (!rgb) {
    return null;
  }
  const [r, g, b] = [rgb[1], rgb[2], rgb[3]].map(Number);
  const a = rgb[4] === undefined ? 1 : Number(rgb[4]);
  const valid = [r, g, b].every(c => c <= CHANNEL_MAX) && a <= 1;
  return valid ? { r, g, b, a } : null;
}

export function blend(top: IRgba, bottom: IRgba): IRgba {
  const mix = (t: number, b: number) => t * top.a + b * (1 - top.a);
  return {
    r: mix(top.r, bottom.r),
    g: mix(top.g, bottom.g),
    b: mix(top.b, bottom.b),
    a: 1
  };
}

function linear(channel: number): number {
  const c = channel / CHANNEL_MAX;
  return c <= LINEAR_THRESHOLD
    ? c / LINEAR_SCALE
    : ((c + GAMMA_OFFSET) / GAMMA_SCALE) ** GAMMA;
}

export function luminance(color: IRgba): number {
  const [wr, wg, wb] = LUMINANCE_WEIGHTS;
  return wr * linear(color.r) + wg * linear(color.g) + wb * linear(color.b);
}

/** WCAG 2 contrast ratio of `text` drawn on `background` over `page`. */
export function contrastRatio(
  text: IRgba,
  background: IRgba,
  page: IRgba
): number {
  const bg = blend(background, page);
  const fg = blend(text, bg);
  const [high, low] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (high + CONTRAST_OFFSET) / (low + CONTRAST_OFFSET);
}
