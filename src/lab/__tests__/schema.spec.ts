import Ajv from 'ajv';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PATTERNS, sanitizePalette } from '../../core';
import { CommandIds, TRANSLATION_DOMAIN } from '../constants';
import {
  DEFAULT_SETTINGS,
  IHighlightSettings,
  readSettings
} from '../settings';

interface IShortcut {
  command: string;
  keys: string[];
  selector: string;
}

interface IPluginSchema {
  'jupyter.lab.shortcuts': IShortcut[];
  'jupyter.lab.internationalization': { domain: string };
  properties: Record<string, { default: unknown }>;
  definitions: { paletteEntry: { properties: Record<string, unknown> } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isShortcut(value: unknown): value is IShortcut {
  return (
    isRecord(value) &&
    typeof value.command === 'string' &&
    typeof value.selector === 'string' &&
    Array.isArray(value.keys) &&
    value.keys.every(key => typeof key === 'string')
  );
}

function isDomain(value: unknown): value is { domain: string } {
  return isRecord(value) && typeof value.domain === 'string';
}

function isSettingProperties(
  value: unknown
): value is Record<string, { default: unknown }> {
  return isRecord(value) && Object.values(value).every(isRecord);
}

function patternChoices(schema: IPluginSchema): string[] {
  const { pattern } = schema.definitions.paletteEntry.properties;
  if (!isRecord(pattern) || !Array.isArray(pattern.oneOf)) {
    throw new Error('pattern must list its choices with oneOf');
  }
  return pattern.oneOf.map(choice =>
    isRecord(choice) && typeof choice.const === 'string' ? choice.const : ''
  );
}

function parseSchema(text: string): IPluginSchema {
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed)) {
    throw new Error('schema must be an object');
  }
  const shortcuts = parsed['jupyter.lab.shortcuts'];
  const domain = parsed['jupyter.lab.internationalization'];
  const { properties, definitions } = parsed;
  if (
    !isRecord(definitions) ||
    !isRecord(definitions.paletteEntry) ||
    !isRecord(definitions.paletteEntry.properties)
  ) {
    throw new Error('schema does not define paletteEntry');
  }
  if (
    !Array.isArray(shortcuts) ||
    !shortcuts.every(isShortcut) ||
    !isDomain(domain) ||
    !isSettingProperties(properties)
  ) {
    throw new Error('schema does not have the expected shape');
  }
  return {
    ...parsed,
    'jupyter.lab.shortcuts': shortcuts,
    'jupyter.lab.internationalization': domain,
    properties,
    definitions: {
      paletteEntry: { properties: definitions.paletteEntry.properties }
    }
  };
}

const COLORS = [
  '#fff',
  '#FFFA',
  '#fff0a0',
  '#fff0a080',
  ' #fff0a0 ',
  '#ff',
  '#fffff',
  '#fffffffff',
  '#ggg',
  'fff0a0',
  'rgb(1, 2, 3)',
  'rgba(255,255,255,0.5)',
  'rgba(0, 0, 0, 1)',
  'rgb( 10 , 20 , 30 )',
  'rgb(256, 0, 0)',
  'rgb(255.5, 0, 0)',
  'rgb(1, 2)',
  'rgba(1, 2, 3, 1.5)',
  'rgba(1, 2, 3, .5)',
  'rgb(-1, 2, 3)',
  'red',
  'hsl(0, 100%, 50%)',
  'url(x)',
  'rgb(1,2,3);color:red',
  'transparent'
];

const PREFIXES = [
  '',
  'hl-',
  'n_',
  '-bad',
  '_bad',
  'with space',
  'dot.',
  'caret^',
  'é',
  'a'.repeat(58),
  'a'.repeat(59),
  'a'.repeat(60),
  'a'.repeat(63),
  'a'.repeat(64)
];

const schemaPath = resolve(__dirname, '../../../schema/plugin.json');
const schema = parseSchema(readFileSync(schemaPath, 'utf8'));
const ajv = new Ajv({ strict: false });

describe('settings schema', () => {
  it('is a valid draft-07 schema', () => {
    expect(ajv.validateSchema(schema)).toBe(true);
  });

  it('declares exactly the setting keys of IHighlightSettings', () => {
    expect(Object.keys(schema.properties).sort()).toEqual(
      Object.keys(DEFAULT_SETTINGS).sort()
    );
  });

  it('has defaults equal to DEFAULT_SETTINGS', () => {
    const defaults = Object.fromEntries(
      Object.entries(schema.properties).map(([key, value]) => [
        key,
        value.default
      ])
    );
    expect(defaults).toEqual(DEFAULT_SETTINGS);
  });

  it('accepts its own defaults and the palette survives sanitizing', () => {
    const validate = ajv.compile(schema);
    const defaults: IHighlightSettings = DEFAULT_SETTINGS;
    expect(validate(defaults)).toBe(true);
    expect(sanitizePalette(defaults.palette)).toEqual(defaults.palette);
  });

  it('rejects out of range delays and unusable prefixes', () => {
    const validate = ajv.compile(schema);
    expect(validate({ tooltipDelay: 5001 })).toBe(false);
    expect(validate({ tooltipDelay: -1 })).toBe(false);
    expect(validate({ notePrefix: '-bad' })).toBe(false);
    expect(validate({ notePrefix: 'a'.repeat(59) })).toBe(true);
    expect(validate({ notePrefix: 'a'.repeat(60) })).toBe(false);
  });

  it('accepts the same note prefixes as the settings reader', () => {
    const validate = ajv.compile(schema);
    const kept = (notePrefix: string): boolean =>
      readSettings({ composite: { notePrefix } }).notePrefix === notePrefix;
    for (const notePrefix of PREFIXES) {
      expect([notePrefix, validate({ notePrefix })]).toEqual([
        notePrefix,
        kept(notePrefix)
      ]);
    }
  });

  it('offers exactly the underline patterns of the core', () => {
    expect(patternChoices(schema)).toEqual([...PATTERNS]);
    const validate = ajv.compile(schema);
    const entry = { name: 'x', color: '#fff' };
    expect(validate({ palette: [{ ...entry, pattern: 'wavy' }] })).toBe(true);
    expect(validate({ palette: [{ ...entry, pattern: 'zigzag' }] })).toBe(
      false
    );
  });

  it('accepts the same color forms as the sanitizer', () => {
    const validate = ajv.compile(schema);
    const accepted = (color: string, darkColor?: string): boolean =>
      validate({ palette: [{ name: 'x', color, darkColor }] });
    const kept = (color: string): boolean =>
      sanitizePalette([{ name: 'x', color }])[0]?.name === 'x';
    for (const color of COLORS) {
      expect([color, accepted(color)]).toEqual([color, kept(color)]);
    }
    expect(accepted('#fff', '')).toBe(true);
    expect(accepted('#fff', 'red')).toBe(false);
    expect(accepted('')).toBe(false);
  });

  it('binds shortcuts to existing commands with distinct keys', () => {
    const commands = new Set<string>(Object.values(CommandIds));
    const shortcuts = schema['jupyter.lab.shortcuts'];
    expect(shortcuts.every(s => commands.has(s.command))).toBe(true);
    const bindings = shortcuts.map(s => `${s.selector} ${s.keys.join()}`);
    expect(new Set(bindings).size).toBe(bindings.length);
  });

  it('uses one selector per shortcut because Lumino rejects commas', () => {
    const shortcuts = schema['jupyter.lab.shortcuts'];
    expect(shortcuts.some(s => s.selector.includes(','))).toBe(false);
  });

  it('uses the translation domain of the extension', () => {
    expect(schema['jupyter.lab.internationalization'].domain).toBe(
      TRANSLATION_DOMAIN
    );
  });
});
