import type { IRgba } from '../contrast';

const CHANNEL_MAX = 255;
const LINEAR_THRESHOLD = 0.03928;
const LINEAR_SCALE = 12.92;
const GAMMA_OFFSET = 0.055;
const GAMMA_SCALE = 1.055;
const GAMMA = 2.4;
const LUMINANCE_WEIGHTS = [0.2126, 0.7152, 0.0722] as const;
const CONTRAST_OFFSET = 0.05;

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
