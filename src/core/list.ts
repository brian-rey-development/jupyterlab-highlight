/** Unlike `push(...items)`, safe for any length: spreading overflows the stack. */
export function appendAll<T>(target: T[], items: readonly T[]): void {
  for (const item of items) {
    target.push(item);
  }
}
