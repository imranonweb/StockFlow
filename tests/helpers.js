/**
 * Test Helpers — Deterministic In-Memory Web Storage Mock.
 * Implements the browser Storage interface for Node unit tests.
 */

export function createMemoryStorage({ quotaBytes = Infinity } = {}) {
  const store = new Map();

  return {
    get length() {
      return store.size;
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(key) {
      const k = String(key);
      return store.has(k) ? store.get(k) : null;
    },
    setItem(key, value) {
      const k = String(key);
      const v = String(value);
      const currentSize = Array.from(store.entries()).reduce(
        (sum, [entryKey, entryVal]) => sum + (entryKey === k ? 0 : entryKey.length + entryVal.length),
        0
      );
      if (currentSize + k.length + v.length > quotaBytes) {
        const err = new Error('QuotaExceededError: Storage limit exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(k, v);
    },
    removeItem(key) {
      store.delete(String(key));
    },
    clear() {
      store.clear();
    },
  };
}
