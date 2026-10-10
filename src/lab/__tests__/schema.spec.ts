import Ajv from 'ajv';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sanitizePalette } from '../../core';
import { CommandIds, TRANSLATION_DOMAIN } from '../constants';
import { DEFAULT_SETTINGS, IHighlightSettings } from '../settings';

interface IShortcut {
  command: string;
  keys: string[];
  selector: string;
}

interface IPluginSchema {
  'jupyter.lab.shortcuts': IShortcut[];
  'jupyter.lab.internationalization': { domain: string };
  properties: Record<string, { default: unknown }>;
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

function parseSchema(text: string): IPluginSchema {
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed)) {
    throw new Error('schema must be an object');
  }
  const shortcuts = parsed['jupyter.lab.shortcuts'];
  const domain = parsed['jupyter.lab.internationalization'];
  const { properties } = parsed;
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
    properties
  };
}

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
    expect(validate({ notePrefix: 'a'.repeat(63) })).toBe(true);
    expect(validate({ notePrefix: 'a'.repeat(64) })).toBe(false);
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
