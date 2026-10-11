export interface IBoundedCacheOptions<K, V> {
  readonly maxEntries: number;
  readonly maxCost: number;
  /** Weight of an entry, for example the length of the text it came from. */
  readonly cost: (key: K, value: V) => number;
}

interface IEntry<V> {
  readonly value: V;
  readonly cost: number;
}

/**
 * Least recently used map bounded by entry count and by total cost. The
 * entry just stored is never evicted, so an oversized value is still served
 * once, and goes first when the next one arrives.
 */
export class BoundedCache<K, V> {
  private readonly _entries = new Map<K, IEntry<V>>();
  private _cost = 0;

  constructor(private readonly _options: IBoundedCacheOptions<K, V>) {}

  get size(): number {
    return this._entries.size;
  }

  get cost(): number {
    return this._cost;
  }

  has(key: K): boolean {
    return this._entries.has(key);
  }

  get(key: K): V | undefined {
    const entry = this._entries.get(key);
    if (entry) {
      this._entries.delete(key);
      this._entries.set(key, entry);
    }
    return entry?.value;
  }

  set(key: K, value: V): void {
    this.delete(key);
    const cost = this._options.cost(key, value);
    this._entries.set(key, { value, cost });
    this._cost += cost;
    this._evict(key);
  }

  delete(key: K): void {
    this._cost -= this._entries.get(key)?.cost ?? 0;
    this._entries.delete(key);
  }

  clear(): void {
    this._entries.clear();
    this._cost = 0;
  }

  private _evict(keep: K): void {
    const { maxEntries, maxCost } = this._options;
    for (const oldest of Array.from(this._entries.keys())) {
      if (oldest === keep || this._within(maxEntries, maxCost)) {
        return;
      }
      this.delete(oldest);
    }
  }

  private _within(maxEntries: number, maxCost: number): boolean {
    return this._entries.size <= maxEntries && this._cost <= maxCost;
  }
}
