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
const HEX_RADIX = 16;
const HEX_DIGITS_PER_CHANNEL = 2;
const RED = 0;
const GREEN = 1;
const BLUE = 2;
const ALPHA = 3;
const RGB_RED_GROUP = 1;
const RGB_GREEN_GROUP = 2;
const RGB_BLUE_GROUP = 3;
const RGB_ALPHA_GROUP = 4;
const MAX_ALPHA = 1;
const HEX_ALPHA_LENGTH = 8;
const HEX_GROUP = 1;

function parseHex(digits: string): IRgba {
  const full = SHORT_HEX_LENGTHS.has(digits.length)
    ? Array.from(digits, d => d + d).join('')
    : digits;
  const channel = (i: number) =>
    parseInt(
      full.slice(i * HEX_DIGITS_PER_CHANNEL, (i + 1) * HEX_DIGITS_PER_CHANNEL),
      HEX_RADIX
    );
  const alpha =
    full.length === HEX_ALPHA_LENGTH ? channel(ALPHA) / CHANNEL_MAX : MAX_ALPHA;
  return { r: channel(RED), g: channel(GREEN), b: channel(BLUE), a: alpha };
}

export function parseColor(value: string): IRgba | null {
  const hex = HEX.exec(value.trim());
  if (hex) {
    return parseHex(hex[HEX_GROUP]);
  }
  const rgb = RGB.exec(value.trim());
  if (!rgb) {
    return null;
  }
  return rgbOf(rgb);
}

function rgbOf(rgb: RegExpExecArray): IRgba | null {
  const [r, g, b] = [
    rgb[RGB_RED_GROUP],
    rgb[RGB_GREEN_GROUP],
    rgb[RGB_BLUE_GROUP]
  ].map(Number);
  const alpha = rgb[RGB_ALPHA_GROUP];
  const a = alpha === undefined ? MAX_ALPHA : Number(alpha);
  const valid = [r, g, b].every(c => c <= CHANNEL_MAX) && a <= MAX_ALPHA;
  return valid ? { r, g, b, a } : null;
}
