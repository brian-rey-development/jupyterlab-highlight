export const REFOCUS_SAME_OFFSETS: readonly number[] = [0];
export const REFOCUS_AFTER_REMOVE_OFFSETS: readonly number[] = [0, -1];
export const POINTER_GRACE_MS = 300;

export type ButtonId =
  | 'edit'
  | 'remove'
  | 'copy'
  | 'save'
  | 'cancel'
  | 'keep'
  | 'discard'
  | 'delete';
