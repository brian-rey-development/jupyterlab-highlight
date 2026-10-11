import { EXTENSION_ID } from './constants';
import { errorText } from './messages';

const MAX_LOGGED = 32;
const logged = new Set<string>();

function logOnce(error: unknown): void {
  const key = errorText(error);
  if (logged.has(key)) {
    return;
  }
  if (logged.size >= MAX_LOGGED) {
    logged.clear();
  }
  logged.add(key);
  console.error(`${EXTENSION_ID}: a state check failed.`, error);
}

/**
 * Lumino asks commands for their label, visibility and state on every menu
 * or palette update, and a throw there breaks the whole menu. Logging each
 * distinct failure once keeps the console readable while the check keeps
 * being asked.
 */
export function safely<T>(check: () => T, fallback: T): T {
  try {
    return check();
  } catch (error) {
    logOnce(error);
    return fallback;
  }
}
