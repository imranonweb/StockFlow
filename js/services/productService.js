/**
 * Product Management Service (Pure Business Logic / Zero DOM).
 *
 * Handles Product CRUD, search, category filtering, sorting, SKU uniqueness,
 * and activity logging while keeping historical orders isolated from price edits.
 */

import { STORAGE_KEYS, readCollection, writeCollection } from '../data/storage.js';
import { formatCurrency, generateId } from '../utils/formatters.js';
import { validateProductInput } from '../utils/validators.js';
import { ACTIVITY_CATEGORIES, logActivity } from './activityService.js';
import { recordAdjustmentEntry } from './inventoryService.js';

export const DEFAULT_CATEGORIES = Object.freeze([
  'Accessories',
  'Audio',
  'Keyboards',
  'Lighting',
  'Storage',
]);

/**
 * Return all stored products.
 */
export function getAllProducts() {
  return readCollection(STORAGE_KEYS.PRODUCTS, []);
}

/**
 * Find a single product by its unique ID.
 * @param {string} id
 */
export function getProductById(id) {
  return getAllProducts().find((p) => p.id === id) ?? null;
}

/**
 * Return sorted unique categories combining defaults and catalog products.
 */
export function getCategories() {
  const set = new Set(DEFAULT_CATEGORIES);
  for (const product of getAllProducts()) {
    if (product.category) set.add(product.category);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

/**
 * Filter and sort catalog products.
 * @param {{ search?: string, category?: string, sortBy?: string }} [options]
 */
export function queryProducts({ search = '', category = 'all', sortBy = 'newest' } = {}) {
  const products = getAllProducts();
  const query = String(search || '').trim().toLowerCase();
  const selectedCategory = String(category || 'all');

  let filtered = products.slice();

  if (selectedCategory !== 'all') {
    filtered = filtered.filter((p) => p.category === selectedCategory);
  }

  if (query) {
    filtered = filtered.filter((p) => {
      const hay = `${p.name} ${p.sku} ${p.category} ${p.id}`.toLowerCase();
      return hay.includes(query);
    });
  }

  filtered.sort((a, b) => {
    switch (sortBy) {
      case 'name_asc':
        return a.name.localeCompare(b.name);
      case 'name_desc':
        return b.name.localeCompare(a.name);
      case 'price_asc':
        return a.price - b.price || a.name.localeCompare(b.name);
      case 'price_desc':
        return b.price - a.price || a.name.localeCompare(b.name);
      case 'stock_asc':
        return a.stock - b.stock || a.name.localeCompare(b.name);
      case 'stock_desc':
        return b.stock - a.stock || a.name.localeCompare(b.name);
      case 'newest':
      default:
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    }
  });

  return filtered;
}

/**
 * Create and persist a new product after full validation.
 * @param {object} input
 */
export function createProduct(input) {
  const products = getAllProducts();
  const validation = validateProductInput(input, products, null);

  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0] || 'Invalid product details.';
    return { ok: false, error: firstError, errors: validation.errors };
  }

  const now = new Date().toISOString();
  const newProduct = {
    id: generateId('PRD'),
    ...validation.sanitized,
    createdAt: now,
    updatedAt: now,
  };

  writeCollection(STORAGE_KEYS.PRODUCTS, [newProduct, ...products]);

  logActivity({
    category: ACTIVITY_CATEGORIES.PRODUCT,
    action: 'product_created',
    entityId: newProduct.id,
    description: `Added product "${newProduct.name}" (${newProduct.sku}) in ${newProduct.category} at ${formatCurrency(newProduct.price)} with ${newProduct.stock} unit(s) in stock.`,
  });

  return { ok: true, data: newProduct };
}

/**
 * Update an existing product.
 * Existing orders retain their original snapshotted prices and are never modified.
 * If stock changes through edit, a corresponding stock adjustment is logged so
 * adjustment history stays auditable.
 * @param {string} id
 * @param {object} input
 */
export function updateProduct(id, input) {
  const products = getAllProducts();
  const index = products.findIndex((p) => p.id === id);

  if (index === -1) {
    return { ok: false, error: 'Product not found.', errors: {} };
  }

  const existing = products[index];
  const validation = validateProductInput(input, products, id);

  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0] || 'Invalid product details.';
    return { ok: false, error: firstError, errors: validation.errors };
  }

  const sanitized = validation.sanitized;
  const updatedProduct = {
    ...existing,
    ...sanitized,
    updatedAt: new Date().toISOString(),
  };

  products[index] = updatedProduct;
  writeCollection(STORAGE_KEYS.PRODUCTS, products);

  // Keep inventory adjustment ledger consistent if stock was edited directly
  const stockDelta = updatedProduct.stock - existing.stock;
  if (stockDelta !== 0) {
    recordAdjustmentEntry({
      productId: updatedProduct.id,
      productName: updatedProduct.name,
      productSku: updatedProduct.sku,
      type: stockDelta > 0 ? 'increase' : 'decrease',
      quantity: Math.abs(stockDelta),
      delta: stockDelta,
      previousStock: existing.stock,
      newStock: updatedProduct.stock,
      reason: 'Product Edit Adjustment',
      note: 'Stock updated via Product Management form',
      referenceId: null,
    });
  }

  const changes = [];
  if (existing.name !== updatedProduct.name) changes.push(`name "${existing.name}" → "${updatedProduct.name}"`);
  if (existing.sku !== updatedProduct.sku) changes.push(`SKU ${existing.sku} → ${updatedProduct.sku}`);
  if (existing.category !== updatedProduct.category) changes.push(`category ${existing.category} → ${updatedProduct.category}`);
  if (existing.price !== updatedProduct.price) {
    changes.push(`price ${formatCurrency(existing.price)} → ${formatCurrency(updatedProduct.price)}`);
  }
  if (existing.stock !== updatedProduct.stock) changes.push(`stock ${existing.stock} → ${updatedProduct.stock}`);
  if (existing.lowStockThreshold !== updatedProduct.lowStockThreshold) {
    changes.push(`threshold ${existing.lowStockThreshold} → ${updatedProduct.lowStockThreshold}`);
  }

  const detailText = changes.length > 0 ? ` (${changes.join(', ')})` : '';
  logActivity({
    category: ACTIVITY_CATEGORIES.PRODUCT,
    action: 'product_updated',
    entityId: updatedProduct.id,
    description: `Updated product "${updatedProduct.name}" (${updatedProduct.sku})${detailText}.`,
  });

  return { ok: true, data: updatedProduct };
}

/**
 * Delete a product from the active catalog.
 * Historical orders keep their snapshotted item metadata and remain accurate.
 * @param {string} id
 */
export function deleteProduct(id) {
  const products = getAllProducts();
  const index = products.findIndex((p) => p.id === id);

  if (index === -1) {
    return { ok: false, error: 'Product not found.' };
  }

  const [removed] = products.splice(index, 1);
  writeCollection(STORAGE_KEYS.PRODUCTS, products);

  logActivity({
    category: ACTIVITY_CATEGORIES.PRODUCT,
    action: 'product_deleted',
    entityId: removed.id,
    description: `Deleted product "${removed.name}" (${removed.sku}) from catalog.`,
  });

  return { ok: true, data: removed };
}
