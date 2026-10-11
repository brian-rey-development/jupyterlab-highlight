import { describe, expect, it } from 'vitest';
import { buildAnchor } from '../note-links';

describe('buildAnchor', () => {
  it('opens safely and never parses the text as markup', () => {
    const anchor = buildAnchor({
      text: '<img src=x onerror=alert(1)>',
      url: 'https://a.dev/'
    });
    expect(anchor.getAttribute('target')).toBe('_blank');
    expect(anchor.getAttribute('rel')).toBe('noopener noreferrer');
    expect(anchor.querySelector('img')).toBeNull();
    expect(anchor.textContent).toBe('<img src=x onerror=alert(1)>');
  });
});
