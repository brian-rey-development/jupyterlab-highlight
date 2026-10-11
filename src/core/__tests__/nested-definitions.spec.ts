import { analyze } from '../analyze';
import { planDeleteDefinition, planRemove } from '../plan/remove';
import { expectOk, select } from './helpers';

function deleteNote(source: string, label = 'a'): string {
  return expectOk(planDeleteDefinition(analyze(source), label));
}

describe('deleting a definition with an empty first line', () => {
  it('removes label and body at top level', () => {
    expect(deleteNote('[^a]:\n    body\n\nafter\n')).toBe('after\n');
  });

  it('removes label and body inside a list item', () => {
    const source = '- [^a]:\n      body\n\nafter\n';
    expect(deleteNote(source)).toBe('- \n\nafter\n');
  });

  it('removes a multi paragraph body but keeps the sibling paragraph', () => {
    const source =
      '- x\n\n  [^a]:\n      body\n      two\n\n      three\n\n  sib\n';
    expect(deleteNote(source)).toBe('- x\n\n  sib\n');
  });

  it('removes the definition of a nested list item', () => {
    const source = '- x\n  - [^a]:\n        body\n\n  sib\n';
    expect(deleteNote(source)).toBe('- x\n  - \n\n  sib\n');
  });

  it('removes the definition inside a quote', () => {
    const source = '> [^a]:\n>\n>     body\n\nafter\n';
    expect(deleteNote(source)).toBe('> \n\nafter\n');
  });

  it('keeps the neighbouring definition of the next item', () => {
    const source = '* [^a]:\n      body\n* [^b]:\n      other\n';
    expect(deleteNote(source)).toBe('* \n* [^b]:\n      other\n');
  });

  it('goes together with the last reference being removed', () => {
    const source =
      '- item ==x==[^a]\n\n  [^a]:\n      body of the note\n\nafter\n';
    const range = select(source, 'x');
    expect(expectOk(planRemove(analyze(source), range))).toBe(
      '- item x\n\nafter\n'
    );
  });
});

describe('body lines indented less than the container requires', () => {
  it('stay, because the parser makes them a separate paragraph', () => {
    const analysis = analyze('- [^a]:\n    body\n\nafter\n');
    expect(analysis.definitions.get('a')?.markdown).toBe('');
    expect(expectOk(planDeleteDefinition(analysis, 'a'))).toContain('body');
  });
});
