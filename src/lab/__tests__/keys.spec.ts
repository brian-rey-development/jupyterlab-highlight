import { describe, expect, it } from 'vitest';
import { keyIntent } from '../keys';

describe('keyIntent', () => {
  const key = (name: string, ctrlKey = false, metaKey = false) => ({
    key: name,
    ctrlKey,
    metaKey
  });

  it('maps Escape to cancel', () => {
    expect(keyIntent(key('Escape'))).toBe('cancel');
  });

  it('maps Ctrl or Cmd with Enter to commit', () => {
    expect(keyIntent(key('Enter', true))).toBe('commit');
    expect(keyIntent(key('Enter', false, true))).toBe('commit');
  });

  it('ignores a bare Enter and other keys', () => {
    expect(keyIntent(key('Enter'))).toBeNull();
    expect(keyIntent(key('a', true))).toBeNull();
  });
});
