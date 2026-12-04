/**
 * Order Management Service (Pure Business Logic / Zero DOM).
 *
 * Critical Business Rules Enforced Here:
 *  1. Creating an order atomically validates ALL items first, then deducts stock.
 *  2. Insufficient stock prevents order creation with zero partial mutations.
 *  3. Existing order prices are snapshotted at creation and never change later.
 *  4. Cancelling an order restores its stock exactly once (double-guarded by
 *     both status === 'Cancelled' and order.stockRestored === true).
 *  5. Strict state machine: Completed orders cannot return to Pending (or any
 *     other state), and Cancelled orders cannot be reopened.
 */

import { STORAGE_KEYS, readCollection, writeCollection } from '../data/storage.js';
import { formatCurrency, generateId, roundCurrency } from '../utils/formatters.js';
import { validateOrderInput } from '../utils/validators.js';
import { ACTIVITY_CATEGORIES, logActivity } from './activityService.js';
import { recordAdjustmentEntry } from './inventoryService.js';

export const ORDER_STATUSES = Object.freeze({
  PENDING: 'Pending',
  PROCESSING: 'Processing',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
});

export const ALLOWED_TRANSITIONS = Object.freeze({
  [ORDER_STATUSES.PENDING]: [
    ORDER_STATUSES.PROCESSING,
    ORDER_STATUSES.COMPLETED,
    ORDER_STATUSES.CANCELLED,
  ],
  [ORDER_STATUSES.PROCESSING]: [
    ORDER_STATUSES.COMPLETED,
    ORDER_STATUSES.CANCELLED,
  ],
  [ORDER_STATUSES.COMPLETED]: [],
  [ORDER_STATUSES.CANCELLED]: [],
});

/**
 * Return all stored orders.
 */
export function getAllOrders() {
  return readCollection(STORAGE_KEYS.ORDERS, []);
}

/**
 * Find a single order by ID.
 * @param {string} id
 */
export function getOrderById(id) {
  return getAllOrders().find((o) => o.id === id) ?? null;
}

/**
 * Return allowed next statuses from a given status according to the state machine.
 * @param {string} currentStatus
 * @returns {string[]}
 */
export function getAllowedNextStatuses(currentStatus) {
  return ALLOWED_TRANSITIONS[currentStatus] ? [...ALLOWED_TRANSITIONS[currentStatus]] : [];
}

/**
 * Search, filter, and sort orders.
 * @param {{ search?: string, status?: string, sortBy?: string }} [options]
 */
export function queryOrders({ search = '', status = 'all', sortBy = 'newest' } = {}) {
  const orders = getAllOrders();
  const query = String(search || '').trim().toLowerCase();
  const selectedStatus = String(status || 'all');

  let filtered = orders.slice();

  if (selectedStatus !== 'all') {
    filtered = filtered.filter((o) => o.status === selectedStatus);
  }

  if (query) {
    filtered = filtered.filter((o) => {
      const itemText = (o.items || [])
        .map((it) => `${it.productName} ${it.productSku}`)
        .join(' ');
      const hay = `${o.id} ${o.customerName} ${o.customerEmail} ${o.status} ${itemText}`.toLowerCase();
      return hay.includes(query);
    });
  }

  filtered.sort((a, b) => {
    switch (sortBy) {
      case 'oldest':
        return Date.parse(a.createdAt) - Date.parse(b.createdAt);
      case 'total_desc':
        return b.total - a.total || Date.parse(b.createdAt) - Date.parse(a.createdAt);
      case 'total_asc':
        return a.total - b.total || Date.parse(b.createdAt) - Date.parse(a.createdAt);
      case 'newest':
      default:
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    }
  });

  return filtered;
}

/**
 * Create a new customer order.
 * Validates all line items (consolidating duplicate product IDs) BEFORE mutating
 * any product stock so insufficient stock never causes partial deductions.
 * @param {{ customerName: string, customerEmail: string, items: Array<{ productId: string, quantity: number | string }>, notes?: string }} input
 */
export function createOrder(input) {
  const validation = validateOrderInput(input);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0] || 'Invalid order details.';
    return { ok: false, error: firstError, errors: validation.errors };
  }

  const { customerName, customerEmail, notes, items } = validation.sanitized;

  // Merge duplicate product rows so combined requested quantity is checked atomically
  const consolidatedMap = new Map();
  for (const item of items) {
    const currentQty = consolidatedMap.get(item.productId) || 0;
    consolidatedMap.set(item.productId, currentQty + item.quantity);
  }

  const products = readCollection(STORAGE_KEYS.PRODUCTS, []);
  const productIndexMap = new Map(products.map((p, idx) => [p.id, idx]));

  // Phase 1: Validate existence and stock sufficiency across ALL products before any write
  const stockErrors = [];
  for (const [productId, requestedQty] of consolidatedMap.entries()) {
    const idx = productIndexMap.get(productId);
    if (idx === undefined) {
      stockErrors.push(`Selected product (${productId}) no longer exists.`);
      continue;
    }
    const product = products[idx];
    if (product.stock < requestedQty) {
      stockErrors.push(
        `Insufficient stock for "${product.name}" (${product.sku}): requested ${requestedQty}, available ${product.stock}.`
      );
    }
  }

  if (stockErrors.length > 0) {
    return {
      ok: false,
      error: stockErrors[0],
      errors: { items: stockErrors.join(' ') },
    };
  }

  // Phase 2: Build immutable price snapshots and apply stock deductions
  const now = new Date().toISOString();
  const orderId = generateId('ORD');
  const orderItems = [];
  const pendingAdjustments = [];
  let grandTotal = 0;
  let totalUnits = 0;

  for (const [productId, quantity] of consolidatedMap.entries()) {
    const idx = productIndexMap.get(productId);
    const product = products[idx];
    const previousStock = product.stock;
    const newStock = previousStock - quantity;

    const unitPrice = roundCurrency(product.price);
    const lineTotal = roundCurrency(unitPrice * quantity);
    grandTotal = roundCurrency(grandTotal + lineTotal);
    totalUnits += quantity;

    products[idx] = {
      ...product,
      stock: newStock,
      updatedAt: now,
    };

    orderItems.push({
      productId: product.id,
      productName: product.name,
      productSku: product.sku,
      unitPrice,
      quantity,
      lineTotal,
    });

    pendingAdjustments.push({
      productId: product.id,
      productName: product.name,
      productSku: product.sku,
      type: 'order_deduction',
      quantity,
      delta: -quantity,
      previousStock,
      newStock,
      reason: `Order ${orderId}`,
      note: `Automatic stock deduction for ${customerName}`,
      referenceId: orderId,
    });
  }

  const newOrder = {
    id: orderId,
    customerName,
    customerEmail,
    items: orderItems,
    total: grandTotal,
    status: ORDER_STATUSES.PENDING,
    stockRestored: false,
    notes,
    createdAt: now,
    updatedAt: now,
  };

  // Phase 3: Persist updated products, order, stock adjustment ledger, and activity log
  writeCollection(STORAGE_KEYS.PRODUCTS, products);

  const existingOrders = getAllOrders();
  writeCollection(STORAGE_KEYS.ORDERS, [newOrder, ...existingOrders]);

  for (const adj of pendingAdjustments) {
    recordAdjustmentEntry(adj);
  }

  logActivity({
    category: ACTIVITY_CATEGORIES.ORDER,
    action: 'order_created',
    entityId: newOrder.id,
    description: `Created order ${newOrder.id} for ${customerName} (${formatCurrency(newOrder.total)}, ${totalUnits} unit${totalUnits === 1 ? '' : 's'}).`,
  });

  return { ok: true, data: newOrder };
}

/**
 * Update an order's status strictly according to ALLOWED_TRANSITIONS.
 * Delegates to cancelOrder() if nextStatus === 'Cancelled'.
 * @param {string} orderId
 * @param {string} nextStatus
 */
export function updateOrderStatus(orderId, nextStatus) {
  const orders = getAllOrders();
  const index = orders.findIndex((o) => o.id === orderId);

  if (index === -1) {
    return { ok: false, error: 'Order not found.' };
  }

  const order = orders[index];
  const validStatuses = Object.values(ORDER_STATUSES);

  if (!validStatuses.includes(nextStatus)) {
    return { ok: false, error: `Invalid order status "${nextStatus}".` };
  }

  if (order.status === nextStatus) {
    return { ok: false, error: `Order ${order.id} is already ${nextStatus}.` };
  }

  if (nextStatus === ORDER_STATUSES.CANCELLED) {
    return cancelOrder(orderId);
  }

  const allowed = ALLOWED_TRANSITIONS[order.status] || [];
  if (!allowed.includes(nextStatus)) {
    if (order.status === ORDER_STATUSES.COMPLETED) {
      return {
        ok: false,
        error: `Completed order ${order.id} cannot be moved back to ${nextStatus}.`,
      };
    }
    if (order.status === ORDER_STATUSES.CANCELLED) {
      return {
        ok: false,
        error: `Cancelled order ${order.id} cannot be changed to ${nextStatus}.`,
      };
    }
    return {
      ok: false,
      error: `Cannot transition order ${order.id} from ${order.status} to ${nextStatus}.`,
    };
  }

  const previousStatus = order.status;
  const updatedOrder = {
    ...order,
    status: nextStatus,
    updatedAt: new Date().toISOString(),
  };

  orders[index] = updatedOrder;
  writeCollection(STORAGE_KEYS.ORDERS, orders);

  logActivity({
    category: ACTIVITY_CATEGORIES.ORDER,
    action: 'order_status_updated',
    entityId: updatedOrder.id,
    description: `Updated order ${updatedOrder.id} status from ${previousStatus} to ${nextStatus}.`,
  });

  return { ok: true, data: updatedOrder };
}

/**
 * Cancel an order and restore its product stock exactly once.
 * Double-guarded by `order.status === 'Cancelled'` AND `order.stockRestored === true`.
 * @param {string} orderId
 */
export function cancelOrder(orderId) {
  const orders = getAllOrders();
  const index = orders.findIndex((o) => o.id === orderId);

  if (index === -1) {
    return { ok: false, error: 'Order not found.' };
  }

  const order = orders[index];

  if (order.status === ORDER_STATUSES.CANCELLED || order.stockRestored === true) {
    return {
      ok: false,
      error: `Order ${order.id} is already cancelled and its stock has already been restored.`,
    };
  }

  if (order.status === ORDER_STATUSES.COMPLETED) {
    return {
      ok: false,
      error: `Completed order ${order.id} cannot be cancelled.`,
    };
  }

  const now = new Date().toISOString();
  const products = readCollection(STORAGE_KEYS.PRODUCTS, []);
  const productIndexMap = new Map(products.map((p, idx) => [p.id, idx]));

  const restorations = [];
  let restoredUnits = 0;
  let skippedDeletedCount = 0;

  for (const item of order.items || []) {
    const pIdx = productIndexMap.get(item.productId);
    if (pIdx === undefined) {
      skippedDeletedCount += 1;
      continue;
    }

    const product = products[pIdx];
    const previousStock = product.stock;
    const newStock = previousStock + item.quantity;

    products[pIdx] = {
      ...product,
      stock: newStock,
      updatedAt: now,
    };

    restoredUnits += item.quantity;
    restorations.push({
      productId: product.id,
      productName: product.name,
      productSku: product.sku,
      type: 'order_restoration',
      quantity: item.quantity,
      delta: item.quantity,
      previousStock,
      newStock,
      reason: `Cancelled Order ${order.id}`,
      note: `Stock restored on cancellation of order for ${order.customerName}`,
      referenceId: order.id,
    });
  }

  const updatedOrder = {
    ...order,
    status: ORDER_STATUSES.CANCELLED,
    stockRestored: true,
    updatedAt: now,
  };

  orders[index] = updatedOrder;

  // Persist products and orders before writing ledger entries
  writeCollection(STORAGE_KEYS.PRODUCTS, products);
  writeCollection(STORAGE_KEYS.ORDERS, orders);

  for (const adj of restorations) {
    recordAdjustmentEntry(adj);
  }

  const deletedNote = skippedDeletedCount > 0
    ? ` (${skippedDeletedCount} deleted catalog item skipped)`
    : '';

  logActivity({
    category: ACTIVITY_CATEGORIES.ORDER,
    action: 'order_cancelled',
    entityId: updatedOrder.id,
    description: `Cancelled order ${updatedOrder.id} for ${order.customerName} and restored ${restoredUnits} unit(s) to stock${deletedNote}.`,
  });

  return { ok: true, data: updatedOrder };
}
