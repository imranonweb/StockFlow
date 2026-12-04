/**
 * Inventory Management Service (Pure Business Logic / Zero DOM).
 *
 * Enforces:
 *  - Stock can never become negative.
 *  - Configurable low-stock thresholds (>= 0).
 *  - Complete stock adjustment history (manual + order-driven).
 *  - Clear classification of In Stock, Low Stock, and Out of Stock.
 */

import { STORAGE_KEYS, readCollection, writeCollection } from '../data/storage.js';
import { generateId } from '../utils/formatters.js';
import { validateStockAdjustmentInput, validateThresholdInput } from '../utils/validators.js';
import { ACTIVITY_CATEGORIES, logActivity } from './activityService.js';

export const STOCK_STATUS = Object.freeze({
  IN_STOCK: 'in_stock',
  LOW_STOCK: 'low_stock',
  OUT_OF_STOCK: 'out_of_stock',
});

export const ADJUSTMENT_REASONS = Object.freeze([
  'Supplier Restock',
  'Customer Return',
  'Damaged / Defective',
  'Inventory Audit Correction',
  'Shrinkage / Lost',
  'Promotional Sample',
  'Other',
]);

/**
 * Classify a product's current stock level against its low-stock threshold.
 * @param {{ stock: number, lowStockThreshold: number }} product
 * @returns {'out_of_stock' | 'low_stock' | 'in_stock'}
 */
export function getStockStatus(product) {
  const stock = Number(product?.stock ?? 0);
  const threshold = Number(product?.lowStockThreshold ?? 0);

  if (stock <= 0) return STOCK_STATUS.OUT_OF_STOCK;
  if (stock <= threshold) return STOCK_STATUS.LOW_STOCK;
  return STOCK_STATUS.IN_STOCK;
}

/**
 * Record an adjustment entry in LocalStorage (shared by manual adjustments and order events).
 * @param {{
 *   productId: string,
 *   productName: string,
 *   productSku: string,
 *   type: 'increase' | 'decrease' | 'order_deduction' | 'order_restoration',
 *   quantity: number,
 *   delta: number,
 *   previousStock: number,
 *   newStock: number,
 *   reason: string,
 *   note?: string,
 *   referenceId?: string | null
 * }} payload
 */
export function recordAdjustmentEntry(payload) {
  const entry = {
    id: generateId('ADJ'),
    productId: payload.productId,
    productName: payload.productName,
    productSku: payload.productSku,
    type: payload.type,
    quantity: Math.abs(Number(payload.quantity)),
    delta: Number(payload.delta),
    previousStock: Number(payload.previousStock),
    newStock: Number(payload.newStock),
    reason: String(payload.reason || 'Adjustment').trim(),
    note: String(payload.note || '').trim(),
    referenceId: payload.referenceId ?? null,
    timestamp: new Date().toISOString(),
  };

  const existing = readCollection(STORAGE_KEYS.ADJUSTMENTS, []);
  writeCollection(STORAGE_KEYS.ADJUSTMENTS, [entry, ...existing]);
  return entry;
}

/**
 * Get inventory summary KPIs across all catalog products.
 */
export function getInventorySummary() {
  const products = readCollection(STORAGE_KEYS.PRODUCTS, []);
  let totalUnits = 0;
  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  for (const product of products) {
    totalUnits += Number(product.stock || 0);
    const status = getStockStatus(product);
    if (status === STOCK_STATUS.OUT_OF_STOCK) outOfStockCount += 1;
    else if (status === STOCK_STATUS.LOW_STOCK) lowStockCount += 1;
    else inStockCount += 1;
  }

  return {
    totalProducts: products.length,
    totalUnits,
    inStockCount,
    lowStockCount,
    outOfStockCount,
    alertCount: lowStockCount + outOfStockCount,
  };
}

/**
 * Query inventory rows with computed `stockStatus`, filtering and sorting.
 * @param {{ search?: string, status?: string, sortBy?: string }} [options]
 */
export function queryInventory({ search = '', status = 'all', sortBy = 'stock_asc' } = {}) {
  const products = readCollection(STORAGE_KEYS.PRODUCTS, []);
  const query = String(search || '').trim().toLowerCase();
  const normalizedStatus = String(status || 'all').toLowerCase();

  let rows = products.map((product) => ({
    ...product,
    stockStatus: getStockStatus(product),
  }));

  if (normalizedStatus !== 'all') {
    rows = rows.filter((item) => item.stockStatus === normalizedStatus);
  }

  if (query) {
    rows = rows.filter((item) => {
      const hay = `${item.name} ${item.sku} ${item.category}`.toLowerCase();
      return hay.includes(query);
    });
  }

  rows.sort((a, b) => {
    switch (sortBy) {
      case 'stock_desc':
        return b.stock - a.stock || a.name.localeCompare(b.name);
      case 'name_asc':
        return a.name.localeCompare(b.name);
      case 'threshold_desc':
        return b.lowStockThreshold - a.lowStockThreshold || a.stock - b.stock;
      case 'stock_asc':
      default:
        return a.stock - b.stock || a.name.localeCompare(b.name);
    }
  });

  return rows;
}

/**
 * Manually increase or decrease stock for a single product.
 * Guarantees stock can never fall below 0.
 * @param {string} productId
 * @param {{ type: 'increase' | 'decrease', quantity: number | string, reason: string, note?: string }} input
 */
export function adjustStock(productId, input) {
  const products = readCollection(STORAGE_KEYS.PRODUCTS, []);
  const index = products.findIndex((p) => p.id === productId);

  if (index === -1) {
    return { ok: false, error: 'Product not found.', errors: {} };
  }

  const product = products[index];
  const validation = validateStockAdjustmentInput({
    ...input,
    currentStock: product.stock,
  });

  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0] || 'Invalid stock adjustment.';
    return { ok: false, error: firstError, errors: validation.errors };
  }

  const { type, quantity, delta, reason, note } = validation.sanitized;
  const previousStock = product.stock;
  const newStock = previousStock + delta;

  // Defensive invariant check even beyond validator
  if (newStock < 0) {
    return {
      ok: false,
      error: `Stock cannot become negative. Available: ${previousStock}.`,
      errors: { quantity: 'Resulting stock cannot be negative.' },
    };
  }

  const now = new Date().toISOString();
  const updatedProduct = {
    ...product,
    stock: newStock,
    updatedAt: now,
  };

  products[index] = updatedProduct;
  writeCollection(STORAGE_KEYS.PRODUCTS, products);

  const adjustment = recordAdjustmentEntry({
    productId: updatedProduct.id,
    productName: updatedProduct.name,
    productSku: updatedProduct.sku,
    type,
    quantity,
    delta,
    previousStock,
    newStock,
    reason,
    note,
    referenceId: null,
  });

  const verb = type === 'increase' ? 'Increased' : 'Decreased';
  const signedDelta = delta > 0 ? `+${delta}` : `${delta}`;
  logActivity({
    category: ACTIVITY_CATEGORIES.INVENTORY,
    action: 'stock_adjusted',
    entityId: updatedProduct.id,
    description: `${verb} stock for ${updatedProduct.name} (${updatedProduct.sku}) by ${signedDelta} (${previousStock} → ${newStock}). Reason: ${reason}.`,
  });

  return { ok: true, data: { product: updatedProduct, adjustment } };
}

/**
 * Update a product's configurable low-stock threshold.
 * @param {string} productId
 * @param {number | string} rawThreshold
 */
export function updateThreshold(productId, rawThreshold) {
  const products = readCollection(STORAGE_KEYS.PRODUCTS, []);
  const index = products.findIndex((p) => p.id === productId);

  if (index === -1) {
    return { ok: false, error: 'Product not found.', errors: {} };
  }

  const validation = validateThresholdInput(rawThreshold);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0] || 'Invalid threshold.';
    return { ok: false, error: firstError, errors: validation.errors };
  }

  const product = products[index];
  const previousThreshold = product.lowStockThreshold;
  const nextThreshold = validation.sanitized.lowStockThreshold;

  if (previousThreshold === nextThreshold) {
    return { ok: true, data: product };
  }

  const updatedProduct = {
    ...product,
    lowStockThreshold: nextThreshold,
    updatedAt: new Date().toISOString(),
  };

  products[index] = updatedProduct;
  writeCollection(STORAGE_KEYS.PRODUCTS, products);

  logActivity({
    category: ACTIVITY_CATEGORIES.INVENTORY,
    action: 'threshold_updated',
    entityId: updatedProduct.id,
    description: `Updated low-stock threshold for ${updatedProduct.name} (${updatedProduct.sku}) from ${previousThreshold} to ${nextThreshold}.`,
  });

  return { ok: true, data: updatedProduct };
}

/**
 * Read stock adjustment history sorted newest-first with optional filters.
 * @param {{ productId?: string | null, type?: string, search?: string, limit?: number | null }} [options]
 */
export function getAdjustmentHistory({ productId = null, type = 'all', search = '', limit = null } = {}) {
  const items = readCollection(STORAGE_KEYS.ADJUSTMENTS, []);
  const normalizedType = String(type || 'all').toLowerCase();
  const query = String(search || '').trim().toLowerCase();

  let filtered = items
    .slice()
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

  if (productId) {
    filtered = filtered.filter((item) => item.productId === productId);
  }

  if (normalizedType !== 'all') {
    filtered = filtered.filter((item) => item.type === normalizedType);
  }

  if (query) {
    filtered = filtered.filter((item) => {
      const hay = `${item.productName} ${item.productSku} ${item.reason} ${item.note} ${item.referenceId ?? ''}`.toLowerCase();
      return hay.includes(query);
    });
  }

  if (typeof limit === 'number' && limit > 0) {
    return filtered.slice(0, limit);
  }

  return filtered;
}
