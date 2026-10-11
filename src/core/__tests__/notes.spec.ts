import fc from 'fast-check';
import { analyze } from '../analyze';
import {
  neutralizeDefinitions,
  normalizeNote,
  parseDefinitionBody,
  serializeDefinition
} from '../notes';
import { planHighlightWithNote, planRecolorWithNote } from '../plan/compound';
import { planRemoveNote, planSetNote } from '../plan/note';
import { planHighlight } from '../plan/highlight';
import { planRecolor } from '../plan/recolor';
import { planDeleteDefinition, planRemove, planRemoveAt } from '../plan/remove';
import {
  expectOk,
  OPTIONS,
  renderHighlighted,
  RENDERERS,
  select
} from './helpers';

const DOC = 'Context matters.\n\nThe model is ==stateless== by design.\n';

describe('note serialization', () => {
  it('writes continuation lines indented by four spaces', () => {
    expect(serializeDefinition('hl-1', 'one\n\ntwo\n  code')).toBe(
      '[^hl-1]: one\n\n    two\n      code'
    );
  });

  it('round trips any note through the document syntax', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), note => {
        const body = parseDefinitionBody(serializeDefinition('n', note));
        return body === normalizeNote(note);
      }),
      { numRuns: 1000 }
    );
  });
});

describe('note edits', () => {
  it('adds a reference and a definition at the end', () => {
    const after = expectOk(
      planSetNote(analyze(DOC), 0, 'Holds no **memory**.', OPTIONS)
    );
    expect(after).toBe(
      'Context matters.\n\nThe model is ==stateless==[^hl-1] by design.\n\n[^hl-1]: Holds no **memory**.\n'
    );
  });

  it('replaces only the definition when editing', () => {
    const first = expectOk(planSetNote(analyze(DOC), 0, 'first', OPTIONS));
    const second = expectOk(
      planSetNote(analyze(first), 0, 'second\n\nparagraph', OPTIONS)
    );
    expect(second).toBe(
      first.replace('[^hl-1]: first', '[^hl-1]: second\n\n    paragraph')
    );
  });

  it('picks the next free label', () => {
    const doc = '==a==[^hl-1] ==b==\n\n[^hl-1]: taken\n';
    const after = expectOk(planSetNote(analyze(doc), 1, 'new', OPTIONS));
    expect(after).toContain('==b==[^hl-2]');
    expect(after.endsWith('[^hl-2]: new\n')).toBe(true);
  });

  it('fills in a dangling reference instead of adding a new one', () => {
    const after = expectOk(
      planSetNote(analyze('==a==[^old]\n'), 0, 'found it', OPTIONS)
    );
    expect(after).toBe('==a==[^old]\n\n[^old]: found it\n');
  });

  it('removes the note byte for byte', () => {
    const noted = expectOk(planSetNote(analyze(DOC), 0, 'note', OPTIONS));
    expect(expectOk(planRemoveNote(analyze(noted), 0))).toBe(DOC);
    expect(expectOk(planSetNote(analyze(noted), 0, '   ', OPTIONS))).toBe(DOC);
  });

  it('removing a highlight also removes its note', () => {
    const noted = expectOk(planSetNote(analyze(DOC), 0, 'note', OPTIONS));
    expect(expectOk(planRemoveAt(analyze(noted), 0))).toBe(
      DOC.replace('==stateless==', 'stateless')
    );
  });

  it('keeps a shared definition while another highlight uses it', () => {
    const doc = '==a==[^n] and ==b==[^n]\n\n[^n]: shared\n';
    const after = expectOk(planRemoveAt(analyze(doc), 0));
    expect(after).toBe('a and ==b==[^n]\n\n[^n]: shared\n');
  });

  it('highlights and annotates a fresh selection in one edit', () => {
    const source = 'Each call is independent.\n';
    const after = expectOk(
      planHighlightWithNote(
        analyze(source),
        select(source, 'independent'),
        'pink',
        'why?',
        OPTIONS
      )
    );
    expect(after).toBe(
      'Each call is ==pink:independent==[^hl-1].\n\n[^hl-1]: why?\n'
    );
    const range = { start: 0, end: after.length };
    expect(expectOk(planRemove(analyze(after), range))).toBe(source);
  });

  it('refuses a note for a selection spanning blocks', () => {
    const source = 'one\n\ntwo\n';
    const result = planHighlightWithNote(
      analyze(source),
      { start: 0, end: source.length },
      'pink',
      'x',
      OPTIONS
    );
    expect(result).toEqual({ ok: false, reason: 'needs-single-block' });
  });

  it('deletes orphaned definitions on request', () => {
    const doc = 'text\n\n[^hl-3]: lost\n';
    expect(expectOk(planDeleteDefinition(analyze(doc), 'hl-3'))).toBe('text\n');
    expect(
      planDeleteDefinition(analyze('==a==[^n]\n\n[^n]: used\n'), 'n').ok
    ).toBe(false);
  });

  it.each(RENDERERS)('never renders note syntax with %s', (_, render) => {
    const noted = expectOk(
      planSetNote(analyze(DOC), 0, 'secret *note*', OPTIONS)
    );
    const html = renderHighlighted(noted, render);
    expect(html).not.toContain('hl-1');
    expect(html).not.toContain('secret');
    expect(html).toContain('jp-hl-has-note');
  });
});

describe('hostile note bodies', () => {
  const HOSTILE = [
    'x\n\n[^hl-9]: injected def',
    '[^a]: first line',
    '> [^a]: quoted',
    '- [^a]: listed',
    'x\n\n   [^a]: indented',
    'x\n\n\t[^a]: tabbed',
    '```\n[^a]: fenced\n```',
    'x\n[^a]: same paragraph',
    '[^a]:',
    '[^hl-1]: self',
    '1. [^z]: x',
    '1) [^z]: x',
    '10. [^z]: x',
    '- 1. [^z]: x',
    '> 1. [^z]: x',
    '> + 1. [^z]: x',
    '123456789. [^z]: x',
    'x\n\n2. [^z]: x\n3. [^y]: y',
    '[ref]: https://example.com',
    '1. [ref]: https://example.com',
    '- item\n\n    [^z]: nested in list'
  ];
  const definitionsAfter = (note: string) => {
    const result = planSetNote(analyze('==a== b\n'), 0, note, OPTIONS);
    return result.ok ? [...analyze(result.source).definitions.keys()] : null;
  };

  it.each(HOSTILE)('never adds a definition for %j', note => {
    expect(definitionsAfter(note)).toEqual(['hl-1']);
  });

  it('keeps the escaped text readable and stable', () => {
    const after = expectOk(
      planSetNote(analyze(DOC), 0, 'x\n\n[^hl-9]: injected def', OPTIONS)
    );
    expect(after).toContain('    \\[^hl-9]: injected def');
    const again = planSetNote(
      analyze(after),
      0,
      'x\n\n\\[^hl-9]: injected def',
      OPTIONS
    );
    expect(again).toEqual({ ok: false, reason: 'unchanged' });
  });

  it('never changes the definition set for arbitrary bodies', () => {
    const line = fc.oneof(
      fc.string({ maxLength: 12 }),
      fc.constantFrom(
        '[^a]: d',
        '  [^b]: d',
        '> [^c]: d',
        '- [^d]: d',
        '[^e]:'
      ),
      fc
        .tuple(
          fc.constantFrom(
            '',
            '1. ',
            '1) ',
            '10. ',
            '- 1. ',
            '> 1. ',
            '> + 1. '
          ),
          fc.constantFrom('', '  ', '    ', '\t', '```\n'),
          fc.constantFrom('[^a]: d', '[^b]:', '[ref]: u', '[^c]: ')
        )
        .map(([list, indent, def]) => `${indent}${list}${def}`)
    );
    fc.assert(
      fc.property(fc.array(line, { maxLength: 5 }), lines => {
        const defs = definitionsAfter(lines.join('\n'));
        return defs === null || (defs.length === 1 && defs[0] === 'hl-1');
      }),
      { numRuns: 1000 }
    );
  });
});

describe('neutralizeDefinitions', () => {
  it('leaves fenced code untouched', () => {
    const fenced = '```\n[^a]: in code\n1. [^b]: in code\n```';
    expect(neutralizeDefinitions(fenced)).toBe(fenced);
    const tilde = '~~~~\n[^a]: in code\n~~~';
    expect(neutralizeDefinitions(tilde)).toBe(tilde);
  });

  it('resumes escaping after the fence closes', () => {
    const text = '```\n[^a]: code\n```\n[^b]: real';
    expect(neutralizeDefinitions(text)).toBe(
      '```\n[^a]: code\n```\n\\[^b]: real'
    );
  });

  it('leaves indented code untouched but not after a list or quote', () => {
    expect(neutralizeDefinitions('x\n\n    [^a]: code')).toBe(
      'x\n\n    [^a]: code'
    );
    expect(neutralizeDefinitions('\t[^a]: code')).toBe('\t[^a]: code');
    expect(neutralizeDefinitions('> [^a]: d')).toBe('> \\[^a]: d');
    expect(neutralizeDefinitions('- x\n\n    [^a]: d')).toBe(
      '- x\n\n    \\[^a]: d'
    );
  });

  it('escapes ordered list markers and link definitions', () => {
    expect(neutralizeDefinitions('10. [^z]: x')).toBe('10. \\[^z]: x');
    expect(neutralizeDefinitions('> + 1. [^z]: x')).toBe('> + 1. \\[^z]: x');
    expect(neutralizeDefinitions('[ref]: u')).toBe('\\[ref]: u');
    expect(neutralizeDefinitions('see [ref] here')).toBe('see [ref] here');
  });

  it('refuses a body that sneaks a definition past the escaping', () => {
    const doc = analyze('==a== b\n');
    const result = planSetNote(doc, 0, '```\n[^a]: x', OPTIONS);
    const defs = result.ok
      ? [...analyze(result.source).definitions.keys()]
      : [];
    expect(defs.filter(id => id !== 'hl-1')).toEqual([]);
  });
});

describe('trailing whitespace', () => {
  const applyThenRemove = (source: string): string | null => {
    const range = select(source, 'world');
    const noted = planHighlightWithNote(
      analyze(source),
      range,
      'yellow',
      'n',
      OPTIONS
    );
    if (!noted.ok) {
      return null;
    }
    const removed = planRemoveAt(analyze(noted.source), 0);
    return removed.ok ? removed.source : null;
  };

  const CASES = [
    'Hello world \n',
    'Hello world  ',
    'Hello world\t',
    'a\n\nHello world  \n\n',
    'Hello world\r\n',
    'Hello world  \r\n\r\n',
    'Hello world \t \n\n\n',
    'Hello world',
    'Hello world\n',
    '  \nHello world \n'
  ];

  it.each(CASES)('apply then remove restores %j byte for byte', source => {
    expect(applyThenRemove(source)).toBe(source);
  });

  it('keeps the trailing spaces ahead of the definition', () => {
    const source = 'Hello world  \n';
    const noted = expectOk(
      planHighlightWithNote(
        analyze(source),
        select(source, 'world'),
        'yellow',
        'n',
        OPTIONS
      )
    );
    expect(noted).toBe('Hello ==world==[^hl-1]  \n\n[^hl-1]: n\n');
  });

  it('uses the line ending of the document for the separator', () => {
    const source = 'Hello world\r\n';
    const noted = expectOk(
      planHighlightWithNote(
        analyze(source),
        select(source, 'world'),
        'yellow',
        'n',
        OPTIONS
      )
    );
    expect(noted).toBe('Hello ==world==[^hl-1]\r\n\r\n[^hl-1]: n\r\n');
  });

  it('is the identity for arbitrary trailing whitespace', () => {
    const blank = fc
      .array(fc.constantFrom(' ', '\t', '\n', '\r\n'), { maxLength: 8 })
      .map(parts => parts.join(''));
    const head = fc.constantFrom('', 'a\n\n', '# t\n\n', '- x\n\n', '> q\n\n');
    fc.assert(
      fc.property(head, blank, (lead, tail) => {
        const source = `${lead}Hello world${tail}`;
        return applyThenRemove(source) === source;
      }),
      { numRuns: 500 }
    );
  });
});

describe('notes on a fresh highlight', () => {
  const source = 'Each call is independent.\n';
  const range = select(source, 'independent');
  const plain = expectOk(
    planHighlight(analyze(source), range, 'pink', OPTIONS)
  );

  it.each(['', '   ', '   \n', '\n\t\n'])(
    'returns the plain highlight for the empty note %j',
    note => {
      const result = planHighlightWithNote(
        analyze(source),
        range,
        'pink',
        note,
        OPTIONS
      );
      expect(expectOk(result)).toBe(plain);
      expect(result.ok && result.changes.map(c => c.kind)).toEqual(['added']);
    }
  );
});

describe('planRecolorWithNote', () => {
  const doc = 'The model is ==stateless== by design.\n';
  const at = (source: string, color: string, note: string, index = 0) =>
    planRecolorWithNote(analyze(source), index, color, note, OPTIONS);

  it('recolors and adds the note in one step', () => {
    const result = at(doc, 'pink', 'why');
    expect(expectOk(result)).toBe(
      'The model is ==pink:stateless==[^hl-1] by design.\n\n[^hl-1]: why\n'
    );
    expect(result.ok && result.changes.map(c => c.kind)).toEqual([
      'recolored',
      'note-set'
    ]);
  });

  it('behaves like a recolor when only the color changes', () => {
    const noted = expectOk(planSetNote(analyze(doc), 0, 'why', OPTIONS));
    const result = at(noted, 'pink', 'why');
    expect(result).toEqual(planRecolor(analyze(noted), 0, 'pink', OPTIONS));
  });

  it('behaves like a note edit when only the note changes', () => {
    expect(at(doc, 'yellow', 'why')).toEqual(
      planSetNote(analyze(doc), 0, 'why', OPTIONS)
    );
  });

  it('removes the note when the color changes and the note is cleared', () => {
    const noted = expectOk(planSetNote(analyze(doc), 0, 'why', OPTIONS));
    const result = at(noted, 'pink', '');
    expect(expectOk(result)).toBe(
      'The model is ==pink:stateless== by design.\n'
    );
  });

  it('is unchanged only when both are unchanged', () => {
    const noted = expectOk(planSetNote(analyze(doc), 0, 'why', OPTIONS));
    expect(at(noted, 'yellow', 'why')).toEqual({
      ok: false,
      reason: 'unchanged'
    });
    expect(at(doc, 'yellow', '')).toEqual({ ok: false, reason: 'unchanged' });
  });

  it('reports the refusal of either half', () => {
    expect(at(doc, 'Not A Color', 'x')).toEqual({
      ok: false,
      reason: 'invalid-color'
    });
    expect(at(doc, 'pink', 'x', 5)).toEqual({
      ok: false,
      reason: 'unknown-highlight'
    });
  });
});

describe('note whitespace and line endings', () => {
  it('keeps hard breaks and code trailing spaces', () => {
    const note = 'first line  \nsecond line\n\n    code  \n    more';
    expect(normalizeNote(note)).toBe(note);
    expect(parseDefinitionBody(serializeDefinition('n', note))).toBe(note);
  });

  it('trims only the ends of the whole note', () => {
    expect(normalizeNote('\n \n  a  \nb  \n \n')).toBe('a  \nb');
  });

  it('normalizes a million blank lines instantly', () => {
    const started = performance.now();
    expect(normalizeNote('\n'.repeat(1_000_000) + 'a')).toBe('a');
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('writes a CRLF document with CRLF throughout', () => {
    const doc = 'A ==b== c\r\n\r\nnext\r\n';
    const result = planSetNote(analyze(doc), 0, 'one\n\ntwo\nthree', OPTIONS);
    const source = expectOk(result);
    expect(source.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    const removed = expectOk(planRemoveNote(analyze(source), 0));
    expect(removed).toBe(doc);
  });

  it('keeps hard break notes through apply and remove', () => {
    const doc = 'A ==b== c\n';
    const noted = expectOk(planSetNote(analyze(doc), 0, 'x  \ny', OPTIONS));
    expect(analyze(noted).definitions.get('hl-1')?.markdown).toBe('x  \ny');
    expect(expectOk(planRemoveNote(analyze(noted), 0))).toBe(doc);
  });
});

describe('orphaned definitions are part of the rendered view', () => {
  const refused = (source: string, index = 0) => {
    const result = planRemoveAt(analyze(source), index);
    return result.ok ? result.source : result.reason;
  };

  it('refuses a removal that turns an orphan and a rule into a heading', () => {
    expect(refused('[^o]: x\n\n[^hl-1]: n\n---\n==b==[^hl-1]')).toBe(
      'unsafe-markup'
    );
  });

  it('refuses a removal that merges an orphan into a paragraph', () => {
    expect(refused('==c d==[^hl-1]\n[^hl-1]: n\n[^o]: orphan')).toBe(
      'unsafe-markup'
    );
  });

  it('deletes definitions that only the removed note referenced', () => {
    const source = '==a==[^hl-1]\n\n[^hl-1]: n [^hl-2]\n\n[^hl-2]: m\n';
    expect(refused(source)).toBe('a\n');
  });

  it('keeps a definition another reference still needs', () => {
    const source =
      '==a==[^hl-1] and [^hl-2]\n\n[^hl-1]: n [^hl-2]\n\n[^hl-2]: m\n';
    const after = refused(source);
    expect(after).toContain('[^hl-2]: m');
    expect(after).not.toContain('hl-1');
  });

  it('refuses deleting an orphan whose neighbours would merge', () => {
    const merged = planDeleteDefinition(analyze('a\n\n[^o]: x\n---\n'), 'o');
    expect(merged.ok).toBe(false);
    const fine = planDeleteDefinition(analyze('a\n\n[^o]: x\n\nb\n'), 'o');
    expect(fine.ok && fine.source).toBe('a\n\nb\n');
  });
});

describe('notes next to links', () => {
  it('attaches a note before a link, where a dangling reference is text', () => {
    const doc = '==**the**==[the](https://example.org/3) $x+1$\n';
    const noted = expectOk(planSetNote(analyze(doc), 0, 'Note: x', OPTIONS));
    expect(noted).toContain('==[^hl-1][the]');
    expect(expectOk(planRemoveNote(analyze(noted), 0))).toBe(doc);
  });
});
