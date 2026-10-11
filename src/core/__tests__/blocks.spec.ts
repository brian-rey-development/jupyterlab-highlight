import { analyze } from '../analyze';
import { blockContext, changedBlocks, definitionSources } from '../blocks';

describe('blocks of the rendered view', () => {
  it('lists only blocks that differ between two versions', () => {
    const before = analyze('one\n\ntwo\n\nthree');
    const after = analyze('one\n\n==two==\n\nthree');
    expect(changedBlocks(before, after)).toEqual([['two', '==two==']]);
  });

  it('ignores attached notes and counts orphans as blocks', () => {
    const noted = analyze('==a==[^hl-1]\n\n[^hl-1]: n\n\n[^o]: orphan');
    const bare = analyze('a\n\n[^o]: orphan');
    expect(changedBlocks(noted, bare)).toEqual([['==a==[^hl-1]', 'a']]);
    expect(blockContext(noted, 1)).toBe('\\[^o]: orphan');
  });

  it('refuses to line up documents with a different block count', () => {
    expect(changedBlocks(analyze('a\n\nb'), analyze('a'))).toBeNull();
  });

  it('keeps the indentation a block was written with', () => {
    expect(blockContext(analyze('text\n\n  indented'), 1)).toBe('  indented');
    expect(blockContext(analyze('x'), 3)).toBeNull();
  });

  it('lists the definitions that stay in the document', () => {
    const analysis = analyze(
      '[l]: https://a.example\n\n==a==[^hl-1]\n\n[^hl-1]: n\n\n[^k]: kept [^k]'
    );
    expect(definitionSources(analysis)).toEqual([
      '[l]: https://a.example',
      '[^k]: kept [^k]'
    ]);
  });
});
