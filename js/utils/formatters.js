/**
 * Formatting, Currency, Date, SKU & ID Utilities (Pure / Zero DOM).
 */

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const dateTimeFormatter = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const dateOnlyFormatter = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

/**
 * Round a numeric currency value safely to 2 decimal places,
 * avoiding IEEE-754 floating-point drift (e.g., 0.1 + 0.2).
 * @param {number} value
 * @returns {number}
 */
export function roundCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Format a numeric value as USD currency (e.g., "$1,249.50").
 * @param {number} amount
 * @returns {string}
 */
export function formatCurrency(amount) {
  return currencyFormatter.format(roundCurrency(amount));
}

/**
 * Format an ISO timestamp into a readable date + time string.
 * @param {string} isoString
 * @returns {string}
 */
export function formatDateTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return dateTimeFormatter.format(date);
}

/**
 * Format an ISO timestamp into a short date string.
 * @param {string} isoString
 * @returns {string}
 */
export function formatDate(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return dateOnlyFormatter.format(date);
}

/**
 * Format an ISO timestamp as human-friendly relative time (e.g., "14m ago").
 * @param {string} isoString
 * @param {number} [nowMs=Date.now()]
 * @returns {string}
 */
export function formatRelativeTime(isoString, nowMs = Date.now()) {
  if (!isoString) return '—';
  const timestamp = new Date(isoString).getTime();
  if (Number.isNaN(timestamp)) return '—';

  const diffSeconds = Math.floor((nowMs - timestamp) / 1000);
  if (diffSeconds < 0) return 'Just now';
  if (diffSeconds < 60) return 'Just now';

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;

  return formatDate(isoString);
}

/**
 * Normalize a SKU by trimming whitespace, collapsing internal spaces to hyphens,
 * and converting to uppercase.
 * @param {string} sku
 * @returns {string}
 */
export function normalizeSku(sku) {
  return String(sku ?? '')
    .trim()
    .replace(/\s+/g, '-')
    .toUpperCase();
}

/**
 * Generate a collision-resistant human-readable ID with prefix (e.g. "PRD-K8M2P1").
 * @param {string} prefix
 * @returns {string}
 */
export function generateId(prefix = 'ID') {
  const cleanPrefix = String(prefix).trim().toUpperCase();
  const timePart = Date.now().toString(36).toUpperCase().slice(-4);
  const randPart = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${cleanPrefix}-${timePart}${randPart}`;
}
