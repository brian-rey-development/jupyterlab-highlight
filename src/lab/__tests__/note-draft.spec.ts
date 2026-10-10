import { describe, expect, it, vi } from 'vitest';
import { attemptSave, keyAction } from '../note-draft';

describe('keyAction', () => {
  it('cancels on Escape even while asking to discard', () => {
    expect(keyAction('cancel', false)).toBe('cancel');
    expect(keyAction('cancel', true)).toBe('cancel');
  });

  it('commits only when the discard question is not showing', () => {
    expect(keyAction('commit', false)).toBe('save');
    expect(keyAction('commit', true)).toBeNull();
  });
});

describe('attemptSave', () => {
  it('passes the outcome through', async () => {
    const failed = vi.fn();
    expect(await attemptSave(async () => 'saved', failed)).toBe('saved');
    expect(await attemptSave(async () => 'changed', failed)).toBe('changed');
    expect(failed).not.toHaveBeenCalled();
  });

  it('turns a rejection into a failure report and a rejected result', async () => {
    const failed = vi.fn();
    const error = new Error('x');
    const result = await attemptSave(() => Promise.reject(error), failed);
    expect(result).toBe('rejected');
    expect(failed).toHaveBeenCalledWith(error);
  });
});
