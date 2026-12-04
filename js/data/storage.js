/**
 * Centralized LocalStorage Repository for StockFlow.
 *
 * All persistence flows through this module so:
 *  1. Storage keys stay versioned and consistent across services.
 *  2. Corrupted JSON payloads fail safely instead of crashing the app.
 *  3. Write errors (e.g. QuotaExceededError) surface explicitly.
 *  4. An in-memory backend can be injected for deterministic unit tests.
 */

export const STORAGE_PREFIX = 'stockflow_v1_';

export const STORAGE_KEYS = Object.freeze({
  PRODUCTS: `${STORAGE_PREFIX}products`,
  ORDERS: `${STORAGE_PREFIX}orders`,
  ADJUSTMENTS: `${STORAGE_PREFIX}adjustments`,
  ACTIVITIES: `${STORAGE_PREFIX}activities`,
  THEME: `${STORAGE_PREFIX}theme`,
  INITIALIZED: `${STORAGE_PREFIX}initialized`,
});

let storageBackend = typeof globalThis.localStorage !== 'undefined'
  ? globalThis.localStorage
  : null;

/**
 * Swap the underlying Storage implementation (primarily for unit tests).
 * @param {Storage | null} backend
 */
export function setStorageBackend(backend) {
  storageBackend = backend;
}

/**
 * Resolve the active storage backend or throw a clear error if unavailable.
 * @returns {Storage}
 */
function getBackend() {
  if (!storageBackend) {
    throw new Error('Storage backend is not available in this environment.');
  }
  return storageBackend;
}

/**
 * Return a deep clone of JSON-serializable data to prevent accidental
 * in-memory reference mutation between callers.
 * @template T
 * @param {T} value
 * @returns {T}
 */
function cloneData(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Read an array collection from storage with safe corruption fallback.
 * @template T
 * @param {string} key
 * @param {T[]} [fallback=[]]
 * @returns {T[]}
 */
export function readCollection(key, fallback = []) {
  const backend = getBackend();
  const raw = backend.getItem(key);

  if (raw === null || raw === undefined) {
    return cloneData(fallback);
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      console.warn(`[StockFlow Storage] Expected array for "${key}", resetting to fallback.`);
      return cloneData(fallback);
    }
    return parsed;
  } catch (error) {
    console.warn(`[StockFlow Storage] Corrupted JSON for "${key}", using fallback.`, error);
    return cloneData(fallback);
  }
}

/**
 * Persist an array collection to storage.
 * @template T
 * @param {string} key
 * @param {T[]} items
 * @returns {T[]}
 */
export function writeCollection(key, items) {
  if (!Array.isArray(items)) {
    throw new TypeError(`Expected an array when writing collection "${key}".`);
  }

  const backend = getBackend();
  const snapshot = cloneData(items);

  try {
    backend.setItem(key, JSON.stringify(snapshot));
    return snapshot;
  } catch (error) {
    throw new Error(`Failed to persist "${key}" to LocalStorage: ${error.message}`);
  }
}

/**
 * Read a primitive string value from storage.
 * @param {string} key
 * @param {string | null} [fallback=null]
 * @returns {string | null}
 */
export function readValue(key, fallback = null) {
  const backend = getBackend();
  const raw = backend.getItem(key);
  return raw === null || raw === undefined ? fallback : raw;
}

/**
 * Write a primitive string value to storage.
 * @param {string} key
 * @param {string} value
 */
export function writeValue(key, value) {
  const backend = getBackend();
  try {
    backend.setItem(key, String(value));
  } catch (error) {
    throw new Error(`Failed to persist value "${key}" to LocalStorage: ${error.message}`);
  }
}

/**
 * Remove a single StockFlow key.
 * @param {string} key
 */
export function removeKey(key) {
  const backend = getBackend();
  backend.removeItem(key);
}

/**
 * Clear all StockFlow domain keys (optionally preserving theme preference).
 * @param {{ preserveTheme?: boolean }} [options]
 */
export function clearAppData({ preserveTheme = true } = {}) {
  const backend = getBackend();
  const keysToClear = [
    STORAGE_KEYS.PRODUCTS,
    STORAGE_KEYS.ORDERS,
    STORAGE_KEYS.ADJUSTMENTS,
    STORAGE_KEYS.ACTIVITIES,
    STORAGE_KEYS.INITIALIZED,
  ];

  if (!preserveTheme) {
    keysToClear.push(STORAGE_KEYS.THEME);
  }

  for (const key of keysToClear) {
    backend.removeItem(key);
  }
}
