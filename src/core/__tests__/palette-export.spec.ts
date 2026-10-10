import fc from 'fast-check';
import { parseColor } from '../contrast';
import { contrastRatio } from './contrast-helpers';
import { studySheet } from '../export';
import {
  DEFAULT_PALETTE,
  paletteStylesheet,
  labelOf,
  resolveDefaultColor,
  sanitizePalette,
  toPaletteEntry
} from '../palette';
import { openMarker } from '../syntax';

const LIGHT = { text: 'rgba(0, 0, 0, 0.87)', page: '#ffffff' };
const DARK = { text: '#ffffff', page: '#111111' };
const AAA = 7;
const DISTINCT_FROM_PAGE = 1.15;

function rgba(value: string) {
  const parsed = parseColor(value);
  if (!parsed) {
    throw new Error(`bad color ${value}`);
  }
  return parsed;
}

describe('default palette', () => {
  it.each(DEFAULT_PALETTE.map(e => [e.name, e] as const))(
    '%s reaches WCAG AAA text contrast in both themes',
    (_, entry) => {
      expect(
        contrastRatio(rgba(LIGHT.text), rgba(entry.color), rgba(LIGHT.page))
      ).toBeGreaterThanOrEqual(AAA);
      expect(
        contrastRatio(rgba(DARK.text), rgba(entry.darkColor), rgba(DARK.page))
      ).toBeGreaterThanOrEqual(AAA);
    }
  );

  it.each(DEFAULT_PALETTE.map(e => [e.name, e] as const))(
    '%s stands out from the page in both themes',
    (_, entry) => {
      const opaque = { r: 0, g: 0, b: 0, a: 0 };
      expect(
        contrastRatio(rgba(entry.color), opaque, rgba(LIGHT.page))
      ).toBeGreaterThan(DISTINCT_FROM_PAGE);
      expect(
        contrastRatio(rgba(entry.darkColor), opaque, rgba(DARK.page))
      ).toBeGreaterThan(DISTINCT_FROM_PAGE);
    }
  );

  it('never relies on color alone', () => {
    const patterns = new Set(DEFAULT_PALETTE.map(e => e.pattern));
    expect(patterns.size).toBe(DEFAULT_PALETTE.length);
    expect(new Set(DEFAULT_PALETTE.map(e => e.label)).size).toBe(
      DEFAULT_PALETTE.length
    );
  });
});

describe('palette settings', () => {
  it('drops invalid entries and duplicate names', () => {
    const palette = sanitizePalette([
      { name: 'ok', color: '#abc', label: 'Fine' },
      { name: 'Bad Name', color: '#abc' },
      { name: 'evil', color: 'red; } body { display: none' },
      { name: 'ok', color: '#000' },
      'nonsense'
    ]);
    expect(palette).toEqual([
      {
        name: 'ok',
        label: 'Fine',
        color: '#abc',
        darkColor: '#abc',
        pattern: 'none'
      }
    ]);
  });

  it('falls back to the defaults when nothing is valid', () => {
    expect(sanitizePalette([])).toEqual(DEFAULT_PALETTE);
    expect(sanitizePalette('x')).toEqual(DEFAULT_PALETTE);
  });

  it('validates a single entry without a default fallback', () => {
    expect(
      toPaletteEntry({ name: 'ok', color: '#abc', pattern: 'wavy' })
    ).toEqual({
      name: 'ok',
      label: 'ok',
      color: '#abc',
      darkColor: '#abc',
      pattern: 'wavy'
    });
    expect(toPaletteEntry({ name: 'ok', color: 'red; }' })).toBeNull();
    expect(toPaletteEntry(null)).toBeNull();
    expect(toPaletteEntry('ok')).toBeNull();
  });

  it('resolves the default color', () => {
    expect(resolveDefaultColor(DEFAULT_PALETTE, 'pink')).toBe('pink');
    expect(resolveDefaultColor(DEFAULT_PALETTE, 'nope')).toBe('yellow');
  });

  it('generates light and dark rules, including the default class', () => {
    const css = paletteStylesheet(DEFAULT_PALETTE.slice(0, 1), 'yellow');
    expect(css).toContain(
      '.jp-hl.jp-hl-c-yellow, .jp-hl.jp-hl-default { --jp-hl-background: #fff0a0;'
    );
    expect(css).toContain(
      "body[data-jp-theme-light='false'] .jp-hl.jp-hl-c-yellow"
    );
  });
});

describe('labelOf', () => {
  it('returns the label of the entry, else the name itself', () => {
    expect(labelOf(DEFAULT_PALETTE, 'green')).toBe('Definition');
    expect(labelOf(DEFAULT_PALETTE, 'teal')).toBe('teal');
    expect(labelOf([], 'yellow')).toBe('yellow');
  });
});

describe('colors', () => {
  it.each([
    ['#fff', { r: 255, g: 255, b: 255, a: 1 }],
    ['#00000080', { r: 0, g: 0, b: 0, a: 128 / 255 }],
    ['rgba(10, 20, 30, 0.5)', { r: 10, g: 20, b: 30, a: 0.5 }],
    ['rgb(300, 0, 0)', null],
    ['red', null]
  ])('parses %s', (value, expected) => {
    expect(parseColor(value)).toEqual(expected);
  });
});

describe('syntax helpers', () => {
  it('spells out the default color when content looks like a prefix', () => {
    expect(openMarker('yellow', 'yellow', 'plain')).toBe('==');
    expect(openMarker('yellow', 'yellow', 'https://example.org')).toBe(
      '==yellow:'
    );
    expect(openMarker('pink', 'yellow', 'x')).toBe('==pink:');
  });
});

describe('study sheet', () => {
  it('keeps highlight syntax and indents notes', () => {
    const sheet = studySheet({
      title: 'notes.md',
      defaultColor: 'yellow',
      emptyText: 'Nothing yet.',
      items: [
        {
          markdown: '**It is stateless.**\nEach call',
          color: 'yellow',
          label: 'Key idea',
          note: 'No memory.\n\nAt all.'
        },
        {
          markdown: 'bounded',
          color: 'pink',
          label: 'Confusing',
          note: null,
          location: 'cell 3'
        }
      ]
    });
    expect(sheet).toBe(
      [
        '# notes.md',
        '',
        '- ==**It is stateless.** Each call== *(Key idea)*',
        '',
        '  No memory.',
        '',
        '  At all.',
        '',
        '- ==pink:bounded== *(Confusing, cell 3)*',
        ''
      ].join('\n')
    );
  });

  it('says so when there is nothing to export', () => {
    expect(
      studySheet({
        title: 't',
        defaultColor: 'yellow',
        emptyText: 'Nothing yet.',
        items: []
      })
    ).toBe('# t\n\nNothing yet.\n');
  });

  const LINE_BREAKS = /[ \t]*(?:\\|  +)?\r?\n[ \t]*/g;
  const lineOf = (markdown: string) =>
    studySheet({
      title: 't',
      defaultColor: 'yellow',
      emptyText: '',
      items: [{ markdown, color: 'yellow', label: '', note: null }]
    }).split('\n')[2];

  it('collapses line breaks like the reference pattern', () => {
    const piece = fc.constantFrom(
      ' ',
      '  ',
      '\t',
      '\\',
      '\n',
      '\r\n',
      'a',
      '\r'
    );
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 24 }), parts => {
        const markdown = parts.join('');
        const expected = markdown.replace(LINE_BREAKS, ' ').trim();
        return lineOf(markdown) === `- ==${expected}==`;
      }),
      { numRuns: 20000 }
    );
  });

  it('collapses long runs of spaces in linear time', () => {
    const start = performance.now();
    const line = lineOf(`a${' '.repeat(20_000)}b\n${' '.repeat(20_000)}c`);
    expect(performance.now() - start).toBeLessThan(500);
    expect(line).toBe(`- ==a${' '.repeat(20_000)}b c==`);
  });
});
