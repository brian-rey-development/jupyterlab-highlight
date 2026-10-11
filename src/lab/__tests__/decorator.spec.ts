import { nullTranslator } from '@jupyterlab/translation';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PALETTE } from '../../core';
import { createMarkDecorator } from '../decorator';
import { NOTED, NOTED_HTML, renderedDoc } from './ui-fixtures';

const decorator = createMarkDecorator({
  trans: nullTranslator.load('test'),
  palette: () => DEFAULT_PALETTE,
  defaultColor: () => 'yellow'
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('createMarkDecorator', () => {
  it('makes a mark a labelled button in the tab order', () => {
    const [mark] = renderedDoc(NOTED, NOTED_HTML, decorator).marks();
    expect(mark.getAttribute('role')).toBe('button');
    expect(mark.getAttribute('tabindex')).toBe('0');
    expect(mark.getAttribute('aria-roledescription')).toBe('highlight');
    expect(mark.getAttribute('aria-label')).toBe('a, Key idea, has note');
    expect(mark.classList.contains('jp-hl-interactive')).toBe(true);
  });

  it('names the color of an explicit palette entry', () => {
    const html = '<p><mark class="jp-hl jp-hl-c-green">a</mark></p>';
    const [mark] = renderedDoc('==green:a==', html, decorator).marks();
    expect(mark.getAttribute('aria-label')).toContain(
      DEFAULT_PALETTE.find(entry => entry.name === 'green')?.label
    );
  });

  it('keeps a mark with a link reachable without nesting a control in a button', () => {
    const html =
      '<p><mark class="jp-hl jp-hl-default"><a href="#">link</a> text</mark></p>';
    const [mark] = renderedDoc('==[link](#) text==', html, decorator).marks();
    expect(mark.getAttribute('tabindex')).toBe('0');
    expect(mark.getAttribute('role')).toBe('group');
    expect(mark.getAttribute('aria-label')).toBe('link text, Key idea');
    expect(mark.querySelector('a')?.hasAttribute('tabindex')).toBe(false);
  });

  it('titles a mark whose note is missing', () => {
    const html =
      '<p><mark class="jp-hl jp-hl-default jp-hl-note-missing">a</mark></p>';
    const [mark] = renderedDoc('==a==[^hl-1]', html, decorator).marks();
    expect(mark.getAttribute('title')).toBe('Note missing');
    expect(mark.getAttribute('aria-label')).toBe('a, Key idea, note missing');
  });

  it('gives no title to a mark with a note', () => {
    const [mark] = renderedDoc(NOTED, NOTED_HTML, decorator).marks();
    expect(mark.hasAttribute('title')).toBe(false);
  });
});
