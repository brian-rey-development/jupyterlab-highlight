import fc from 'fast-check';
import { analyze } from '../analyze';
import {
  normalizeNote,
  parseDefinitionBody,
  serializeDefinition
} from '../notes';
import {
  planHighlightWithNote,
  planRemoveNote,
  planSetNote
} from '../plan/note';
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
