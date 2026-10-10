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

const schemaPath = resolve(__dirname, '../../../schema/plugin.json');
const schema = JSON.parse(readFileSync(schemaPath, 'utf8')) as IPluginSchema;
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
