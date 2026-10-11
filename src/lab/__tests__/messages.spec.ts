import { nullTranslator } from '@jupyterlab/translation';
import { describe, expect, it } from 'vitest';
import { errorText, problemMessage } from '../messages';

const trans = nullTranslator.load('jupyterlab_highlight');

describe('errorText', () => {
  it('reads the message of an error and prints anything else', () => {
    expect(errorText(new Error('boom'))).toBe('boom');
    expect(errorText('plain')).toBe('plain');
    expect(errorText(42)).toBe('42');
    expect(errorText(null)).toBe('null');
  });
});

describe('problemMessage', () => {
  it('words a failed edit generically', () => {
    expect(problemMessage(trans, 'edit-failed')).toBe(
      'The edit could not be applied.'
    );
  });

  it('points to the real settings path for an unknown color', () => {
    expect(problemMessage(trans, 'invalid-color')).toContain(
      'Settings > Settings Editor > Highlight'
    );
  });
});
