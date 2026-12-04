import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createMemoryStorage } from './helpers.js';
import { setStorageBackend } from '../js/data/storage.js';
import { seedIfEmpty, resetDemoData } from '../js/data/seed.js';
import { createProduct, updateProduct, getProductById } from '../js/services/productService.js';
import { adjustStock, updateThreshold, getAdjustmentHistory } from '../js/services/inventoryService.js';
import {
  createOrder,
  updateOrderStatus,
  cancelOrder,
  getOrderById,
  ORDER_STATUSES,
} from '../js/services/orderService.js';
import { getDashboardMetrics } from '../js/services/dashboardService.js';
import { getActivities } from '../js/services/activityService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

describe('Static Shell & Module Graph Integrity', () => {
  it('verifies index.html assets exist and all required shell DOM IDs are present', () => {
    const htmlPath = path.join(ROOT_DIR, 'index.html');
    const html = fs.readFileSync(htmlPath, 'utf8');

    // Verify all local CSS and JS asset references exist on disk
    const assetMatches = [...html.matchAll(/(?:href|src)="(\.\/[^"]+)"/g)].map((m) => m[1]);
    assert.ok(assetMatches.length >= 6, 'Expected at least 5 CSS + 1 JS module reference');

    for (const relAsset of assetMatches) {
      const fullPath = path.join(ROOT_DIR, relAsset.slice(2));
      assert.ok(fs.existsSync(fullPath), `Referenced asset missing: ${relAsset}`);
    }

    // Verify every persistent shell ID queried by app.js, modal.js, and toast.js exists in index.html
    const requiredShellIds = [
      'sidebar',
      'sidebar-backdrop',
      'sidebar-open-btn',
      'sidebar-close-btn',
      'nav-low-stock-badge',
      'reset-demo-btn',
      'page-title',
      'page-subtitle',
      'topbar-actions',
      'theme-toggle-btn',
      'app-view',
      'modal-root',
      'toast-root',
    ];

    for (const id of requiredShellIds) {
      assert.match(html, new RegExp(`id="${id}"`), `Missing shell element #${id} in index.html`);
    }
  });

  it('imports all UI view and component ES modules cleanly with valid exports', async () => {
    const iconsMod = await import('../js/ui/icons.js');
    const toastMod = await import('../js/ui/toast.js');
    const modalMod = await import('../js/ui/modal.js');
    const dashMod = await import('../js/ui/dashboardView.js');
    const prodMod = await import('../js/ui/productsView.js');
    const invMod = await import('../js/ui/inventoryView.js');
    const ordMod = await import('../js/ui/ordersView.js');
    const actMod = await import('../js/ui/activityView.js');

    assert.equal(typeof iconsMod.icon, 'function');
    assert.equal(typeof toastMod.showToast, 'function');
    assert.equal(typeof modalMod.openModal, 'function');
    assert.equal(typeof modalMod.confirmAction, 'function');
    assert.equal(typeof dashMod.renderDashboardView, 'function');
    assert.equal(typeof prodMod.renderProductsView, 'function');
    assert.equal(typeof invMod.renderInventoryView, 'function');
    assert.equal(typeof ordMod.renderOrdersView, 'function');
    assert.equal(typeof actMod.renderActivityView, 'function');
  });
});

describe('Full End-to-End Admin Session Workflow', () => {
  beforeEach(() => {
    setStorageBackend(createMemoryStorage());
  });

  it('executes a complete multi-module session while preserving every domain invariant', () => {
    // 1. Seed initial demo state & check Dashboard metrics
    assert.equal(seedIfEmpty(), true);
    const m0 = getDashboardMetrics();
    assert.equal(m0.totalProducts, 10);
    assert.equal(m0.totalOrders, 6);
    assert.equal(m0.totalRevenue, 2803.49);
    assert.equal(m0.totalAlertCount, 4);

    // 2. Add a new product
    const webcamRes = createProduct({
      name: 'Webcam 4K Pro',
      sku: 'wc-vd-400',
      category: 'Accessories',
      price: 149.99,
      stock: 12,
      lowStockThreshold: 4,
    });
    assert.equal(webcamRes.ok, true);
    const webcamId = webcamRes.data.id;

    // 3. Edit price of AeroKey Mechanical Keyboard (PRD-1001) from $129 -> $145
    //    and verify historical order ORD-5006 keeps snapshotted $129.00 unitPrice
    const aeroBefore = getProductById('PRD-1001');
    const editPriceRes = updateProduct('PRD-1001', { ...aeroBefore, price: 145.0 });
    assert.equal(editPriceRes.ok, true);
    assert.equal(getOrderById('ORD-5006').items[0].unitPrice, 129.0);
    assert.equal(getOrderById('ORD-5006').total, 337.99);

    // 4. Inventory: reject negative stock decrease, then restock out-of-stock SSD (PRD-1005)
    const negRes = adjustStock('PRD-1004', {
      type: 'decrease',
      quantity: 10,
      reason: 'Damaged / Defective',
    });
    assert.equal(negRes.ok, false);
    assert.equal(getProductById('PRD-1004').stock, 4);

    const restockRes = adjustStock('PRD-1005', {
      type: 'increase',
      quantity: 6,
      reason: 'Supplier Restock',
      note: 'PO-9910',
    });
    assert.equal(restockRes.ok, true);
    assert.equal(getProductById('PRD-1005').stock, 6);

    const threshRes = updateThreshold(webcamId, 5);
    assert.equal(threshRes.ok, true);

    // 5. Orders: reject insufficient stock, create valid order, walk lifecycle, lock Completed
    const badOrder = createOrder({
      customerName: 'Elena Vance',
      customerEmail: 'elena@example.com',
      items: [{ productId: webcamId, quantity: 50 }],
    });
    assert.equal(badOrder.ok, false);
    assert.equal(getProductById(webcamId).stock, 12);

    const goodOrder = createOrder({
      customerName: 'Elena Vance',
      customerEmail: 'elena@example.com',
      items: [{ productId: webcamId, quantity: 2 }],
      notes: 'Priority courier',
    });
    assert.equal(goodOrder.ok, true);
    assert.equal(getProductById(webcamId).stock, 10);

    const newOrderId = goodOrder.data.id;
    assert.equal(updateOrderStatus(newOrderId, ORDER_STATUSES.PROCESSING).ok, true);
    assert.equal(updateOrderStatus(newOrderId, ORDER_STATUSES.COMPLETED).ok, true);
    assert.equal(updateOrderStatus(newOrderId, ORDER_STATUSES.PENDING).ok, false);
    assert.equal(cancelOrder(newOrderId).ok, false);

    // 6. Cancel Pending order ORD-5006 once -> restores stock; second cancel -> blocked
    const aeroStockBeforeCancel = getProductById('PRD-1001').stock; // 24
    const cancelOnce = cancelOrder('ORD-5006');
    assert.equal(cancelOnce.ok, true);
    assert.equal(getProductById('PRD-1001').stock, aeroStockBeforeCancel + 2);
    assert.equal(cancelOrder('ORD-5006').ok, false);
    assert.equal(getProductById('PRD-1001').stock, aeroStockBeforeCancel + 2);

    // 7. Verify Activity Log recorded every action & Adjustment History updated
    const activities = getActivities();
    const actions = new Set(activities.map((a) => a.action));
    for (const expectedAction of [
      'product_created',
      'product_updated',
      'stock_adjusted',
      'threshold_updated',
      'order_created',
      'order_status_updated',
      'order_cancelled',
    ]) {
      assert.ok(actions.has(expectedAction), `Expected activity action "${expectedAction}"`);
    }

    assert.ok(getAdjustmentHistory().length >= 8);

    // 8. Reset Demo Data restores clean baseline
    resetDemoData();
    assert.equal(getDashboardMetrics().totalProducts, 10);
    assert.equal(getDashboardMetrics().totalOrders, 6);
  });
});
