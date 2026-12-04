/**
 * Theme Service — Light / Dark Mode State & Persistence (Bonus Feature).
 */

import { STORAGE_KEYS, readValue, writeValue } from '../data/storage.js';

export const THEMES = Object.freeze({
  LIGHT: 'light',
  DARK: 'dark',
});

/**
 * Resolve active theme from LocalStorage, falling back to OS preference or light.
 * @returns {'light' | 'dark'}
 */
export function getTheme() {
  const saved = readValue(STORAGE_KEYS.THEME, null);
  if (saved === THEMES.LIGHT || saved === THEMES.DARK) {
    return saved;
  }

  if (
    typeof globalThis.window !== 'undefined' &&
    typeof globalThis.window.matchMedia === 'function' &&
    globalThis.window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return THEMES.DARK;
  }

  return THEMES.LIGHT;
}

/**
 * Persist a valid theme choice.
 * @param {'light' | 'dark'} theme
 * @returns {'light' | 'dark'}
 */
export function setTheme(theme) {
  const normalized = theme === THEMES.DARK ? THEMES.DARK : THEMES.LIGHT;
  writeValue(STORAGE_KEYS.THEME, normalized);
  return normalized;
}

/**
 * Toggle between light and dark mode and persist the result.
 * @returns {'light' | 'dark'}
 */
export function toggleTheme() {
  const next = getTheme() === THEMES.DARK ? THEMES.LIGHT : THEMES.DARK;
  return setTheme(next);
}
