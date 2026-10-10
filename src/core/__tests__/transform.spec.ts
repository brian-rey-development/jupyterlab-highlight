import { analyze } from '../analyze';
import { applyEdits } from '../diff';
import {
  mayContainSyntax,
  renderSource,
  stripHighlightTags
} from '../transform';
import { frontMatterLength, renderedOffset } from '../frontmatter';
import { RENDERERS } from './helpers';

const render = (source: string) => renderSource(analyze(source));

describe('render transform', () => {
  it('turns markers into mark tags with color classes', () => {
    expect(render('a ==b== ==pink:c==')).toBe(
      'a <mark class="jp-hl jp-hl-default">b</mark> <mark class="jp-hl jp-hl-c-pink">c</mark>'
    );
  });

  it('flags notes and missing notes', () => {
    expect(render('==a==[^n]\n\n[^n]: note\n')).toBe(
      '<mark class="jp-hl jp-hl-default jp-hl-has-note">a</mark>\n\n\n'
    );
    expect(render('==a==[^gone]')).toBe(
      '<mark class="jp-hl jp-hl-default jp-hl-note-missing">a</mark>'
    );
  });

  it('keeps orphaned definitions visible', () => {
    expect(render('text\n\n[^hl-1]: lost\n')).toBe('text\n\n\\[^hl-1]: lost\n');
  });

  it('leaves code, math and raw html untouched', () => {
    const source =
      '`==a==` $b==c==d$ <span title="==e==">f</span>\n\n```\n==g==\n```\n';
    expect(render(source)).toBe(source);
  });

  it('has a cheap pre check', () => {
    expect(mayContainSyntax('plain text')).toBe(false);
    expect(mayContainSyntax('a ==b==')).toBe(true);
    expect(mayContainSyntax('note[^1]')).toBe(true);
  });

  it.each(RENDERERS)(
    'produces sanitizer friendly html with %s',
    (_, toHtml) => {
      const html = toHtml(render('# ==Title== here\n\n- ==**bold** item==\n'));
      expect(html).toContain('<mark class="jp-hl jp-hl-default">Title</mark>');
      expect(html).toContain(
        '<mark class="jp-hl jp-hl-default"><strong>bold</strong> item</mark>'
      );
    }
  );
});

describe('front matter', () => {
  it('finds the offset of the rendered part', () => {
    const text = '---\ntitle: x\n---\n# Body\n';
    expect(frontMatterLength(text)).toBe(17);
    expect(renderedOffset(text, '# Body\n')).toBe(17);
    expect(renderedOffset('# Body\n', '# Body\n')).toBe(0);
    expect(renderedOffset('# Changed\n', '# Body\n')).toBeNull();
  });
});

describe('stripHighlightTags', () => {
  const PLAIN_SAMPLES = [
    'a ==b== ==pink:c==',
    '**==bold== and _==nested==_** text',
    '`==a==` and ==b== in [a link](http://x)\n\n> ==quoted==\n'
  ];
  const NOTED_SAMPLES = [
    '==a==[^n] ==b==\n\n[^n]: note\n',
    '==a==[^gone]',
    'text\n\n[^hl-1]: lost\n'
  ];

  it.each(PLAIN_SAMPLES)('equals the source without markers for %j', source => {
    const analysis = analyze(source);
    const markers = analysis.highlights.flatMap(h => [
      { ...h.open, text: '' },
      { ...h.close, text: '' }
    ]);
    expect(stripHighlightTags(renderSource(analysis))).toBe(
      applyEdits(source, markers)
    );
  });

  it.each(NOTED_SAMPLES)('leaves no mark tags for %j', source => {
    const stripped = stripHighlightTags(render(source));
    expect(stripped).not.toContain('<mark');
    expect(stripped).not.toContain('</mark>');
  });

  it('keeps tags that renderSource does not emit', () => {
    const html = '<mark data-x="1">keep <span class="a">b</span>';
    expect(stripHighlightTags(html)).toBe(html);
  });
});
