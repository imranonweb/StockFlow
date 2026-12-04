import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { createMemoryStorage } from './helpers.js';
import { setStorageBackend } from '../js/data/storage.js';
import { seedIfEmpty } from '../js/data/seed.js';

import {
  createProduct,
  updateProduct,
  deleteProduct,
  getProductById,
  queryProducts,
} from '../js/services/productService.js';
import {
  adjustStock,
  updateThreshold,
  getStockStatus,
  getInventorySummary,
  getAdjustmentHistory,
  STOCK_STATUS,
} from '../js/services/inventoryService.js';
import {
  createOrder,
  updateOrderStatus,
  cancelOrder,
  getOrderById,
  queryOrders,
  ORDER_STATUSES,
} from '../js/services/orderService.js';
import { getDashboardMetrics } from '../js/services/dashboardService.js';
import { getActivities, ACTIVITY_CATEGORIES } from '../js/services/activityService.js';
import { getTheme, setTheme, toggleTheme, THEMES } from '../js/services/themeService.js';

describe('Product Service', () => {
  beforeEach(() => {
    setStorageBackend(createMemoryStorage());
  });

  it('creates, queries, sorts, updates, and deletes products with activity logging', () => {
    const p1 = createProduct({
      name: 'Desk Lamp',
      sku: 'dl-001',
      category: 'Lighting',
      price: 49.99,
      stock: 10,
      lowStockThreshold: 3,
    });
    assert.equal(p1.ok, true);
    assert.equal(p1.data.sku, 'DL-001');

    const p2 = createProduct({
      name: 'USB Hub',
      sku: 'uh-002',
      category: 'Accessories',
      price: 29.5,
      stock: 25,
      lowStockThreshold: 5,
    });
    assert.equal(p2.ok, true);

    // Duplicate SKU must fail
    const dup = createProduct({
      name: 'Other Lamp',
      sku: 'DL-001',
      category: 'Lighting',
      price: 55,
      stock: 4,
      lowStockThreshold: 2,
    });
    assert.equal(dup.ok, false);
    assert.ok(dup.errors.sku);

    // Search + category filter + price sort
    assert.equal(queryProducts({ search: 'hub' }).length, 1);
    assert.equal(queryProducts({ category: 'Lighting' }).length, 1);
    const byPriceAsc = queryProducts({ sortBy: 'price_asc' });
    assert.equal(byPriceAsc[0].id, p2.data.id);

    // Updating stock directly also logs an adjustment entry
    const upd = updateProduct(p1.data.id, {
      ...p1.data,
      price: 59.99,
      stock: 15,
    });
    assert.equal(upd.ok, true);
    assert.equal(upd.data.price, 59.99);
    const adjHistory = getAdjustmentHistory({ productId: p1.data.id });
    assert.equal(adjHistory.length, 1);
    assert.equal(adjHistory[0].delta, 5);

    // Delete
    const del = deleteProduct(p2.data.id);
    assert.equal(del.ok, true);
    assert.equal(getProductById(p2.data.id), null);

    // Activities logged for create, update, delete
    const productLogs = getActivities({ category: ACTIVITY_CATEGORIES.PRODUCT });
    assert.equal(productLogs.length, 4);
  });
});

describe('Inventory Service', () => {
  beforeEach(() => {
    setStorageBackend(createMemoryStorage());
  });

  it('adjusts stock, blocks negative stock, updates thresholds, and records history', () => {
    const created = createProduct({
      name: 'Studio Monitor',
      sku: 'SM-100',
      category: 'Audio',
      price: 210,
      stock: 5,
      lowStockThreshold: 4,
    });
    const id = created.data.id;

    // Increase stock
    const inc = adjustStock(id, {
      type: 'increase',
      quantity: 3,
      reason: 'Supplier Restock',
      note: 'Batch A',
    });
    assert.equal(inc.ok, true);
    assert.equal(inc.data.product.stock, 8);
    assert.equal(getStockStatus(inc.data.product), STOCK_STATUS.IN_STOCK);

    // Decrease below 0 MUST be blocked
    const negAttempt = adjustStock(id, {
      type: 'decrease',
      quantity: 9,
      reason: 'Damaged / Defective',
    });
    assert.equal(negAttempt.ok, false);
    assert.equal(getProductById(id).stock, 8);

    // Decrease to low stock
    const dec = adjustStock(id, {
      type: 'decrease',
      quantity: 5,
      reason: 'Damaged / Defective',
    });
    assert.equal(dec.ok, true);
    assert.equal(dec.data.product.stock, 3);
    assert.equal(getStockStatus(dec.data.product), STOCK_STATUS.LOW_STOCK);

    // Decrease to exact 0 -> out of stock
    const zeroOut = adjustStock(id, {
      type: 'decrease',
      quantity: 3,
      reason: 'Shrinkage / Lost',
    });
    assert.equal(zeroOut.ok, true);
    assert.equal(zeroOut.data.product.stock, 0);
    assert.equal(getStockStatus(zeroOut.data.product), STOCK_STATUS.OUT_OF_STOCK);

    // Threshold update
    const threshBad = updateThreshold(id, -2);
    assert.equal(threshBad.ok, false);

    const threshOk = updateThreshold(id, 10);
    assert.equal(threshOk.ok, true);
    assert.equal(threshOk.data.lowStockThreshold, 10);

    // History & summary
    const history = getAdjustmentHistory({ productId: id });
    assert.equal(history.length, 3);
    assert.equal(history[0].newStock, 0);
    assert.equal(getInventorySummary().outOfStockCount, 1);
  });
});

describe('Order Service — Critical Business Rules', () => {
  let prodA;
  let prodB;

  beforeEach(() => {
    setStorageBackend(createMemoryStorage());
    prodA = createProduct({
      name: 'Mechanical Keyboard',
      sku: 'KB-01',
      category: 'Keyboards',
      price: 100.0,
      stock: 10,
      lowStockThreshold: 3,
    }).data;

    prodB = createProduct({
      name: 'Wireless Mouse',
      sku: 'MS-01',
      category: 'Accessories',
      price: 50.0,
      stock: 4,
      lowStockThreshold: 2,
    }).data;
  });

  it('Rule 1: creating an order automatically deducts stock and logs adjustments', () => {
    const res = createOrder({
      customerName: 'Alex Carter',
      customerEmail: 'alex@example.com',
      items: [
        { productId: prodA.id, quantity: 3 },
        { productId: prodB.id, quantity: 2 },
      ],
    });

    assert.equal(res.ok, true);
    assert.equal(res.data.total, 400.0);
    assert.equal(res.data.status, ORDER_STATUSES.PENDING);
    assert.equal(getProductById(prodA.id).stock, 7);
    assert.equal(getProductById(prodB.id).stock, 2);

    const adjustments = getAdjustmentHistory({ type: 'order_deduction' });
    assert.equal(adjustments.length, 2);
  });

  it('Rule 2: insufficient stock prevents order creation ATOMICALLY (no partial deduction)', () => {
    // Item 1 (prodA qty 3) is valid, Item 2 (prodB qty 5 > 4) fails
    const failed = createOrder({
      customerName: 'Alex Carter',
      customerEmail: 'alex@example.com',
      items: [
        { productId: prodA.id, quantity: 3 },
        { productId: prodB.id, quantity: 5 },
      ],
    });

    assert.equal(failed.ok, false);
    assert.match(failed.error, /Insufficient stock/i);
    // CRITICAL: prodA stock must NOT have been deducted
    assert.equal(getProductById(prodA.id).stock, 10);
    assert.equal(getProductById(prodB.id).stock, 4);
    assert.equal(queryOrders().length, 0);
  });

  it('Rule 2b: duplicate product rows in the same order are merged before stock check', () => {
    // 3 + 3 = 6 > 4 available on prodB
    const failed = createOrder({
      customerName: 'Alex Carter',
      customerEmail: 'alex@example.com',
      items: [
        { productId: prodB.id, quantity: 3 },
        { productId: prodB.id, quantity: 3 },
      ],
    });

    assert.equal(failed.ok, false);
    assert.equal(getProductById(prodB.id).stock, 4);
  });

  it('Rules 3 & 4: cancelling restores stock EXACTLY ONCE (idempotent)', () => {
    const order = createOrder({
      customerName: 'Samira Khan',
      customerEmail: 'samira@example.com',
      items: [{ productId: prodA.id, quantity: 4 }],
    }).data;

    assert.equal(getProductById(prodA.id).stock, 6);

    // First cancel -> restores 4 units
    const cancel1 = cancelOrder(order.id);
    assert.equal(cancel1.ok, true);
    assert.equal(cancel1.data.status, ORDER_STATUSES.CANCELLED);
    assert.equal(cancel1.data.stockRestored, true);
    assert.equal(getProductById(prodA.id).stock, 10);

    // Second cancel -> rejected, stock stays 10 (NOT 14!)
    const cancel2 = cancelOrder(order.id);
    assert.equal(cancel2.ok, false);
    assert.equal(getProductById(prodA.id).stock, 10);

    // Attempting cancel via updateOrderStatus -> also rejected, stock stays 10
    const cancel3 = updateOrderStatus(order.id, ORDER_STATUSES.CANCELLED);
    assert.equal(cancel3.ok, false);
    assert.equal(getProductById(prodA.id).stock, 10);
  });

  it('Rule 5: a Completed order cannot return to Pending, Processing, or Cancelled', () => {
    const order = createOrder({
      customerName: 'Jordan Lee',
      customerEmail: 'jordan@example.com',
      items: [{ productId: prodA.id, quantity: 1 }],
    }).data;

    assert.equal(updateOrderStatus(order.id, ORDER_STATUSES.PROCESSING).ok, true);
    assert.equal(updateOrderStatus(order.id, ORDER_STATUSES.COMPLETED).ok, true);

    const backToPending = updateOrderStatus(order.id, ORDER_STATUSES.PENDING);
    assert.equal(backToPending.ok, false);
    assert.match(backToPending.error, /cannot be moved back/i);

    const backToProcessing = updateOrderStatus(order.id, ORDER_STATUSES.PROCESSING);
    assert.equal(backToProcessing.ok, false);

    const cancelCompleted = cancelOrder(order.id);
    assert.equal(cancelCompleted.ok, false);

    assert.equal(getOrderById(order.id).status, ORDER_STATUSES.COMPLETED);
  });

  it('Rule 6: updating product price MUST NOT change existing order prices or totals', () => {
    const order = createOrder({
      customerName: 'Taylor Brooks',
      customerEmail: 'taylor@example.com',
      items: [{ productId: prodA.id, quantity: 2 }],
    }).data;

    assert.equal(order.items[0].unitPrice, 100.0);
    assert.equal(order.total, 200.0);

    // Raise product price from $100 to $175
    const upd = updateProduct(prodA.id, { ...getProductById(prodA.id), price: 175.0 });
    assert.equal(upd.ok, true);

    // Historical order MUST keep $100 unit price and $200 total
    const persistedOrder = getOrderById(order.id);
    assert.equal(persistedOrder.items[0].unitPrice, 100.0);
    assert.equal(persistedOrder.total, 200.0);
  });

  it('handles cancelling an order cleanly even if one of its products was deleted', () => {
    const order = createOrder({
      customerName: 'Morgan Reid',
      customerEmail: 'morgan@example.com',
      items: [
        { productId: prodA.id, quantity: 2 },
        { productId: prodB.id, quantity: 1 },
      ],
    }).data;

    deleteProduct(prodB.id);
    const cancel = cancelOrder(order.id);
    assert.equal(cancel.ok, true);
    assert.equal(getProductById(prodA.id).stock, 10);
    assert.equal(getOrderById(order.id).stockRestored, true);
  });
});

describe('Dashboard & Theme Services', () => {
  beforeEach(() => {
    setStorageBackend(createMemoryStorage());
  });

  it('dynamically calculates KPIs, excludes cancelled orders from revenue & top sellers', () => {
    seedIfEmpty();
    const initial = getDashboardMetrics();

    assert.equal(initial.totalProducts, 10);
    assert.equal(initial.totalOrders, 6);
    assert.equal(initial.cancelledOrdersCount, 1);
    assert.equal(initial.outOfStockCount, 1);
    assert.equal(initial.lowStockCount, 3);
    assert.equal(initial.totalAlertCount, 4);

    // Total revenue of the 5 non-cancelled seeded orders:
    // 337.99 + 455.00 + 589.00 + 643.00 + 778.50 = 2803.49
    assert.equal(initial.totalRevenue, 2803.49);

    // Cancelling Pending order ORD-5006 ($337.99) dynamically reduces revenue
    const cancelled = cancelOrder('ORD-5006');
    assert.equal(cancelled.ok, true);

    const updated = getDashboardMetrics();
    assert.equal(updated.totalRevenue, 2465.5);
    assert.equal(updated.cancelledOrdersCount, 2);
    assert.ok(updated.topSellingProducts.length > 0);
  });

  it('persists and toggles dark/light theme preference', () => {
    assert.equal(getTheme(), THEMES.LIGHT);
    assert.equal(toggleTheme(), THEMES.DARK);
    assert.equal(getTheme(), THEMES.DARK);
    assert.equal(setTheme(THEMES.LIGHT), THEMES.LIGHT);
    assert.equal(getTheme(), THEMES.LIGHT);
  });
});
