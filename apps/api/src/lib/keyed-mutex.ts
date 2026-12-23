/**
 * Simple in-process FIFO async mutex keyed by string.
 * Coordinates concurrent operations on shared in-memory keys within a single Node.js process.
 */
export class KeyedMutex {
  private readonly tails = new Map<string, Promise<void>>();

  async runExclusive<T>(key: string, fn: () => Promise<T> | T): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => current);
    this.tails.set(key, tail);

    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (this.tails.get(key) === tail) {
        this.tails.delete(key);
      }
    }
  }

  /**
   * Acquires locks for multiple unique keys in deterministic sorted order to prevent deadlocks.
   */
  async runExclusiveSorted<T>(keys: readonly string[], fn: () => Promise<T> | T): Promise<T> {
    const uniqueSorted = Array.from(new Set(keys)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

    const acquireAt = (index: number): Promise<T> => {
      const key = uniqueSorted[index];
      if (key === undefined) {
        return Promise.resolve().then(fn);
      }
      return this.runExclusive(key, () => acquireAt(index + 1));
    };

    return acquireAt(0);
  }
}
