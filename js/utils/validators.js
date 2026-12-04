/**
 * Pure Validation Utilities for Products, Inventory Adjustments, Thresholds, and Orders.
 *
 * Every validator returns { valid: boolean, errors: Record<string, string>, sanitized: object | null }
 * so both UI forms (inline field errors) and domain services share a single source of truth.
 */

import { normalizeSku, roundCurrency } from './formatters.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SKU_PATTERN = /^[A-Z0-9][A-Z0-9-_]{1,31}$/;

/**
 * Parse a strict non-negative integer from string or number input.
 * Rejects decimals (e.g., "2.5"), empty strings, NaN, and negative values.
 * @param {unknown} raw
 * @returns {number | null}
 */
function parseStrictInteger(raw) {
  if (raw === '' || raw === null || raw === undefined) return null;
  const num = Number(raw);
  if (!Number.isInteger(num)) return null;
  return num;
}

/**
 * Validate product creation or edit payload.
 * @param {object} input
 * @param {Array<{ id: string, sku: string }>} [existingProducts=[]]
 * @param {string | null} [editingId=null]
 */
export function validateProductInput(input = {}, existingProducts = [], editingId = null) {
  const errors = {};

  const name = String(input.name ?? '').trim();
  const sku = normalizeSku(input.sku ?? '');
  const category = String(input.category ?? '').trim();
  const rawPrice = input.price;
  const parsedPrice = rawPrice === '' || rawPrice === null || rawPrice === undefined
    ? Number.NaN
    : Number(rawPrice);
  const stock = parseStrictInteger(input.stock);
  const lowStockThreshold = parseStrictInteger(input.lowStockThreshold);

  if (name.length < 2) {
    errors.name = 'Product name must be at least 2 characters.';
  } else if (name.length > 120) {
    errors.name = 'Product name cannot exceed 120 characters.';
  }

  if (!sku) {
    errors.sku = 'SKU is required.';
  } else if (!SKU_PATTERN.test(sku)) {
    errors.sku = 'SKU must be 2–32 alphanumeric characters (hyphens/underscores allowed).';
  } else {
    const duplicate = existingProducts.find(
      (p) => normalizeSku(p.sku) === sku && p.id !== editingId
    );
    if (duplicate) {
      errors.sku = `SKU "${sku}" is already used by "${duplicate.name}".`;
    }
  }

  if (category.length < 2) {
    errors.category = 'Please select or enter a category.';
  } else if (category.length > 60) {
    errors.category = 'Category cannot exceed 60 characters.';
  }

  if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
    errors.price = 'Price must be a valid number greater than 0.';
  } else if (parsedPrice > 1_000_000) {
    errors.price = 'Price exceeds maximum allowed value.';
  }

  if (stock === null || stock < 0) {
    errors.stock = 'Stock quantity must be a whole number of 0 or greater.';
  }

  if (lowStockThreshold === null || lowStockThreshold < 0) {
    errors.lowStockThreshold = 'Low-stock threshold must be a whole number of 0 or greater.';
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    errors,
    sanitized: valid
      ? {
          name,
          sku,
          category,
          price: roundCurrency(parsedPrice),
          stock,
          lowStockThreshold,
        }
      : null,
  };
}

/**
 * Validate manual inventory stock adjustment.
 * Enforces the critical non-negative stock invariant.
 * @param {{ type: string, quantity: unknown, reason: string, note?: string, currentStock: number }} input
 */
export function validateStockAdjustmentInput(input = {}) {
  const errors = {};

  const type = String(input.type ?? '').trim().toLowerCase();
  const quantity = parseStrictInteger(input.quantity);
  const reason = String(input.reason ?? '').trim();
  const note = String(input.note ?? '').trim();
  const currentStock = Number(input.currentStock);

  if (type !== 'increase' && type !== 'decrease') {
    errors.type = 'Adjustment type must be either increase or decrease.';
  }

  if (quantity === null || quantity < 1) {
    errors.quantity = 'Adjustment quantity must be a whole number of at least 1.';
  }

  if (!reason) {
    errors.reason = 'Please provide a reason for this stock adjustment.';
  }

  if (note.length > 240) {
    errors.note = 'Note cannot exceed 240 characters.';
  }

  if (!errors.type && !errors.quantity && type === 'decrease') {
    if (!Number.isInteger(currentStock) || currentStock - quantity < 0) {
      errors.quantity = `Cannot decrease by ${quantity}. Only ${Math.max(0, currentStock)} unit(s) available in stock.`;
    }
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    errors,
    sanitized: valid
      ? {
          type,
          quantity,
          delta: type === 'increase' ? quantity : -quantity,
          reason,
          note,
        }
      : null,
  };
}

/**
 * Validate low-stock threshold update.
 * @param {unknown} rawThreshold
 */
export function validateThresholdInput(rawThreshold) {
  const errors = {};
  const lowStockThreshold = parseStrictInteger(rawThreshold);

  if (lowStockThreshold === null || lowStockThreshold < 0) {
    errors.lowStockThreshold = 'Threshold must be a whole number of 0 or greater.';
  } else if (lowStockThreshold > 100_000) {
    errors.lowStockThreshold = 'Threshold is unrealistically high.';
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    errors,
    sanitized: valid ? { lowStockThreshold } : null,
  };
}

/**
 * Validate customer order creation payload (shape & field validation).
 * Stock availability is enforced atomically in orderService.
 * @param {{ customerName: string, customerEmail: string, items: Array<{ productId: string, quantity: unknown }>, notes?: string }} input
 */
export function validateOrderInput(input = {}) {
  const errors = {};

  const customerName = String(input.customerName ?? '').trim();
  const customerEmail = String(input.customerEmail ?? '').trim().toLowerCase();
  const notes = String(input.notes ?? '').trim();
  const rawItems = Array.isArray(input.items) ? input.items : [];

  if (customerName.length < 2) {
    errors.customerName = 'Customer name must be at least 2 characters.';
  } else if (customerName.length > 100) {
    errors.customerName = 'Customer name cannot exceed 100 characters.';
  }

  if (!customerEmail) {
    errors.customerEmail = 'Customer email is required.';
  } else if (!EMAIL_PATTERN.test(customerEmail)) {
    errors.customerEmail = 'Please enter a valid email address.';
  }

  if (notes.length > 300) {
    errors.notes = 'Order notes cannot exceed 300 characters.';
  }

  const sanitizedItems = [];
  if (rawItems.length === 0) {
    errors.items = 'An order must include at least one product.';
  } else {
    for (let i = 0; i < rawItems.length; i += 1) {
      const item = rawItems[i] || {};
      const productId = String(item.productId ?? '').trim();
      const quantity = parseStrictInteger(item.quantity);

      if (!productId) {
        errors.items = `Line item #${i + 1} is missing a selected product.`;
        break;
      }
      if (quantity === null || quantity < 1) {
        errors.items = `Line item #${i + 1} quantity must be a whole number of at least 1.`;
        break;
      }
      sanitizedItems.push({ productId, quantity });
    }
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    errors,
    sanitized: valid
      ? {
          customerName,
          customerEmail,
          notes,
          items: sanitizedItems,
        }
      : null,
  };
}
