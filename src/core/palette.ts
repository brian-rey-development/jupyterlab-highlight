import { parseColor } from './contrast';
import { isColorName } from './syntax';
import {
  COLOR_CLASS_PREFIX,
  DEFAULT_COLOR_CLASS,
  MARK_CLASS
} from './transform';

export const PATTERNS = [
  'none',
  'solid',
  'dashed',
  'dotted',
  'double',
  'wavy'
] as const;
export type Pattern = (typeof PATTERNS)[number];

export interface IPaletteEntry {
  /** Name used in the syntax, `==name:text==`. Lowercase, digits, hyphens. */
  readonly name: string;
  /** Meaning shown to the reader, for example "Key idea". */
  readonly label: string;
  /** Background in light themes, hex or rgb(a). */
  readonly color: string;
  /** Background in dark themes, hex or rgb(a). */
  readonly darkColor: string;
  /** Underline style, so colors are never the only distinction. */
  readonly pattern: Pattern;
}

export const DEFAULT_PALETTE: readonly IPaletteEntry[] = [
  {
    name: 'yellow',
    label: 'Key idea',
    color: '#fff0a0',
    darkColor: '#5c4b00',
    pattern: 'none'
  },
  {
    name: 'green',
    label: 'Definition',
    color: '#c9f2c7',
    darkColor: '#1e4d2b',
    pattern: 'solid'
  },
  {
    name: 'blue',
    label: 'Example',
    color: '#cfe5ff',
    darkColor: '#1c3d63',
    pattern: 'dashed'
  },
  {
    name: 'pink',
    label: 'Confusing',
    color: '#ffd3e6',
    darkColor: '#6a1f3f',
    pattern: 'wavy'
  },
  {
    name: 'purple',
    label: 'To review',
    color: '#e4d7ff',
    darkColor: '#43306b',
    pattern: 'dotted'
  }
];

export const DEFAULT_COLOR = 'yellow';
const MAX_LABEL_LENGTH = 60;
const DARK_THEME = "body[data-jp-theme-light='false']";

function isPattern(value: unknown): value is Pattern {
  return PATTERNS.some(pattern => pattern === value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function str(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value.trim() : '';
}

export function toPaletteEntry(raw: unknown): IPaletteEntry | null {
  if (!isRecord(raw)) {
    return null;
  }
  const name = str(raw, 'name');
  const color = str(raw, 'color');
  const darkColor = str(raw, 'darkColor') || color;
  if (!isColorName(name) || !parseColor(color) || !parseColor(darkColor)) {
    return null;
  }
  const label = str(raw, 'label').slice(0, MAX_LABEL_LENGTH) || name;
  const pattern = isPattern(raw.pattern) ? raw.pattern : 'none';
  return { name, label, color, darkColor, pattern };
}

/**
 * Validate a palette coming from user settings. Invalid entries are
 * dropped (colors must be hex or rgb(a), so no CSS can be injected) and
 * duplicate names keep their first occurrence.
 */
export function sanitizePalette(raw: unknown): IPaletteEntry[] {
  const entries = Array.isArray(raw) ? raw.map(toPaletteEntry) : [];
  const seen = new Set<string>();
  const valid = entries.filter((e): e is IPaletteEntry => {
    const fresh = e !== null && !seen.has(e.name);
    if (e) {
      seen.add(e.name);
    }
    return fresh;
  });
  return valid.length > 0 ? valid : [...DEFAULT_PALETTE];
}

export function resolveDefaultColor(
  palette: readonly IPaletteEntry[],
  wanted: unknown
): string {
  const match = palette.find(e => e.name === wanted);
  return (match ?? palette[0]).name;
}

export function labelOf(
  palette: readonly IPaletteEntry[],
  name: string
): string {
  return palette.find(e => e.name === name)?.label ?? name;
}

function rule(selector: string, background: string, pattern: Pattern): string {
  const line = pattern === 'none' ? 'none' : 'underline';
  const style = pattern === 'none' ? 'solid' : pattern;
  return `${selector} { --jp-hl-background: ${background}; --jp-hl-line: ${line}; --jp-hl-line-style: ${style}; }`;
}

function entryRules(
  entry: IPaletteEntry,
  selectors: readonly string[]
): string[] {
  const light = selectors.map(s => `.${MARK_CLASS}${s}`).join(', ');
  const dark = selectors
    .map(s => `${DARK_THEME} .${MARK_CLASS}${s}`)
    .join(', ');
  return [
    rule(light, entry.color, entry.pattern),
    rule(dark, entry.darkColor, entry.pattern)
  ];
}

export function paletteStylesheet(
  palette: readonly IPaletteEntry[],
  defaultColor: string
): string {
  return palette
    .flatMap(entry => {
      const selectors = [`.${COLOR_CLASS_PREFIX}${entry.name}`];
      const isDefault = entry.name === defaultColor;
      return entryRules(
        entry,
        isDefault ? [...selectors, `.${DEFAULT_COLOR_CLASS}`] : selectors
      );
    })
    .join('\n');
}
