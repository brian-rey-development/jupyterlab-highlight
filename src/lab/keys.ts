import { KEYS } from './constants';

export type KeyIntent = 'cancel' | 'commit';

export function keyIntent(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'isComposing'>
): KeyIntent | null {
  if (event.isComposing) {
    return null;
  }
  if (event.key === KEYS.escape) {
    return 'cancel';
  }
  const accel = event.ctrlKey || event.metaKey;
  return event.key === KEYS.enter && accel ? 'commit' : null;
}
