/**
 * Activity Log Service — Centralized Timestamped Audit Trail (Pure / Zero DOM).
 */

import { STORAGE_KEYS, readCollection, writeCollection } from '../data/storage.js';
import { generateId } from '../utils/formatters.js';

export const ACTIVITY_CATEGORIES = Object.freeze({
  PRODUCT: 'product',
  INVENTORY: 'inventory',
  ORDER: 'order',
  SYSTEM: 'system',
});

const MAX_ACTIVITY_ENTRIES = 500;

/**
 * Append a new timestamped activity entry to LocalStorage.
 * Stored newest-first and capped to keep LocalStorage bounded.
 * @param {{ category: string, action: string, description: string, entityId?: string | null }} payload
 */
export function logActivity({ category, action, description, entityId = null }) {
  const entry = {
    id: generateId('ACT'),
    category: category || ACTIVITY_CATEGORIES.SYSTEM,
    action: String(action || 'event'),
    description: String(description || '').trim(),
    entityId: entityId ?? null,
    timestamp: new Date().toISOString(),
  };

  const existing = readCollection(STORAGE_KEYS.ACTIVITIES, []);
  const updated = [entry, ...existing].slice(0, MAX_ACTIVITY_ENTRIES);
  writeCollection(STORAGE_KEYS.ACTIVITIES, updated);
  return entry;
}

/**
 * Retrieve activity entries sorted newest-first with optional category and text search filters.
 * @param {{ category?: string, search?: string, limit?: number | null }} [options]
 */
export function getActivities({ category = 'all', search = '', limit = null } = {}) {
  const items = readCollection(STORAGE_KEYS.ACTIVITIES, []);
  const normalizedCategory = String(category || 'all').toLowerCase();
  const query = String(search || '').trim().toLowerCase();

  let filtered = items
    .slice()
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

  if (normalizedCategory !== 'all') {
    filtered = filtered.filter((item) => item.category === normalizedCategory);
  }

  if (query) {
    filtered = filtered.filter((item) => {
      const hay = `${item.description} ${item.action} ${item.entityId ?? ''} ${item.category}`.toLowerCase();
      return hay.includes(query);
    });
  }

  if (typeof limit === 'number' && limit > 0) {
    return filtered.slice(0, limit);
  }

  return filtered;
}
