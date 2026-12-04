# AI Usage Documentation — StockFlow

This document maintains an honest, complete record of how AI coding assistance was used while developing **StockFlow – Smart Inventory & Order Management System**, including prompts, code examples, manual/review modifications, testing methodology, and AI flaws caught and corrected.

---

## 1. Meaningful Prompts Used

1. **Architecture & Master Planning**
   > *"Plan StockFlow step by step like a senior developer using strictly HTML5, CSS3, Vanilla JS (ES6+), and LocalStorage. Separate pure business logic from DOM rendering, centralize LocalStorage, enforce all order/inventory invariants, include Dark Mode as a bonus feature, and organize into clean committable milestones."*

2. **Centralized Storage, Seed Data & Validation Layer**
   > *"Build a centralized LocalStorage adapter with versioned keys, corruption recovery, explicit write-error propagation, and an injectable backend for unit tests. Add a fictional e-commerce seed dataset, currency/date/SKU formatters, XSS HTML escaping, pure validators, and `node --test` unit tests."*

3. **Pure Business Logic Services & Invariant Enforcement**
   > *"Implement the pure domain service layer (`activityService`, `productService`, `inventoryService`, `orderService`, `dashboardService`, `themeService`) with zero DOM coupling. Enforce atomic multi-item stock deduction, duplicate line-item merging, immutable historical order pricing, a strict order status state machine (`Completed` cannot return to `Pending`), idempotent single-restoration cancellation, non-negative stock, and write exhaustive unit tests."*

4. **Shared UI Shell, Accessible Modals/Toasts, SPA Router & Dark Mode**
   > *"Build an inline SVG icon helper, accessible toast notification system, Promise-based confirmation & modal manager (with Escape/backdrop dismissal and focus restoration), and a hash-based SPA router in `js/app.js` with deep-link query params, live sidebar low-stock badge updates, mobile drawer controls, demo-data reset confirmation, and live Dark Mode toggling."*

5. **Dashboard & Dynamic Analytics View**
   > *"Build `css/views.css` and `js/ui/dashboardView.js` displaying dynamic KPI cards (Total Products, Total Orders, Total Revenue excluding cancelled orders, Stock Alerts), Recent Orders table, Low-Stock & Out-of-Stock alert list with quick restock drill-down, and Top-Selling Products leaderboard with proportional bars and empty states."*

6. **Product Management CRUD, Search, Filter & Sort View**
   > *"Build `js/ui/productsView.js` supporting Add/Edit/Delete product workflows, live debounced search without losing input focus, dynamic category filter + `<datalist>` custom category entry, price/stock/name sorting, inline field-level error rendering synced with `validators.js`, confirmation modal before delete, and quick links to Inventory stock adjustment."*

7. **Inventory Management, Thresholds & Adjustment History View**
   > *"Build `js/ui/inventoryView.js` with a 4-card stock health summary, filter pill tabs (`All`, `Out of Stock`, `Low Stock`, `In Stock`), debounced search & sort, Increase/Decrease Stock modal with live resulting-stock preview and negative-stock rejection, configurable low-stock threshold modal with live status preview, deep-link support (`?status=...` and `?adjust=<productId>`), and a filterable Stock Adjustment History ledger."*

8. **Order Management, Multi-Item Creation & Lifecycle UI**
   > *"Build `js/ui/ordersView.js` with status KPI cards, status filter tabs, debounced search & sort, Create Order modal with dynamic multi-item line builder (live subtotals, grand total, and combined-row stock check), Order Details modal showing immutable snapshotted prices, state-machine status actions (`Completed` locked from returning to `Pending`), confirmed idempotent cancellation, and deep-link support (`?action=new` and `?orderId=...`)."*

9. **Activity Log View & End-to-End Integration Verification**
   > *"Build `js/ui/activityView.js` displaying the chronological audit feed with category filter tabs, live counts, debounced search, and clickable Order ID links; then audit deep-link URL state cleanup and write end-to-end multi-module integration tests (`tests/e2eWorkflow.test.js`) plus `README.md`."*

---

## 2. Examples of AI-Generated Code Used

### Example A — FOUC-Free Pre-Render Theme Initialization (`index.html`)
Applied in `<head>` so reloading in Dark Mode sets `data-theme="dark"` before CSS paints:

```javascript
(function () {
  try {
    var saved = localStorage.getItem('stockflow_v1_theme');
    var preferred = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    var theme = saved === 'dark' || saved === 'light' ? saved : preferred;
    document.documentElement.setAttribute('data-theme', theme);
  } catch (_) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
```

### Example B — Atomic Multi-Item Stock Pre-Flight Check (`js/services/orderService.js`)
Consolidates duplicate product rows first, then verifies every requested item has sufficient stock **before** mutating any product record:

```javascript
const consolidatedMap = new Map();
for (const item of items) {
  const currentQty = consolidatedMap.get(item.productId) || 0;
  consolidatedMap.set(item.productId, currentQty + item.quantity);
}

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
  return { ok: false, error: stockErrors[0], errors: { items: stockErrors.join(' ') } };
}
```

### Example C — Promise-Based Destructive Action Confirmation (`js/ui/modal.js`)
Allows views to await user confirmation cleanly before executing `deleteProduct`, `cancelOrder`, or `resetDemoData`:

```javascript
const confirmed = await confirmAction({
  title: `Cancel Order ${order.id}?`,
  message: `Cancelling this order for ${order.customerName} (${formatCurrency(order.total)}) will permanently mark it as Cancelled and restore ${totalUnits} unit(s) back to product inventory.`,
  confirmLabel: 'Cancel Order & Restore Stock',
  cancelLabel: 'Keep Order',
  variant: 'danger',
});
if (!confirmed) return false;
```

---

## 3. Modifications Made to AI-Generated Code

1. **Scoped Event Delegation to Child View Roots (`js/ui/*.js`)**:
   - Replaced root `#app-view` listener attachment with `.view-stack` listener attachment so route switches automatically garbage-collect old listeners instead of stacking duplicates.
2. **One-Shot Hash Query Parameter Cleanup (`js/ui/inventoryView.js`, `js/ui/ordersView.js`)**:
   - Added `window.history.replaceState(null, '', '#inventory')` and `window.history.replaceState(null, '', '#orders')` immediately after consuming deep-link action parameters (`?adjust=<productId>`, `?orderId=<id>`, `?action=new`). Without this modification, refreshing the browser or clicking *Reset Demo Data* while still on that URL would unexpectedly pop the modal open a second time.
3. **Direct Stock Edit Ledger Consistency (`js/services/productService.js`)**:
   - Enhanced `updateProduct()` so that if an admin changes a product's `stock` quantity directly inside the Edit Product modal (rather than the Inventory Adjust modal), a `Product Edit Adjustment` entry is still written to `StockAdjustment`—preventing silent discrepancies between current stock and adjustment history.
4. **Status-Dropdown Cancellation Safeguard (`js/services/orderService.js`)**:
   - Made `updateOrderStatus(orderId, 'Cancelled')` delegate directly to `cancelOrder(orderId)` so no caller can mark an order `Cancelled` without triggering single-restoration stock recovery.

---

## 4. How Generated Code Was Tested

1. **Automated Unit & Integration Suite (`node --test`)**:
   - **`tests/storageAndUtils.test.js` (15 tests):** Defensive cloning, corrupted JSON recovery, `QuotaExceededError` propagation, `seedIfEmpty` idempotency, IEEE-754 currency rounding (`0.1 + 0.2 === 0.3`), SKU normalization, XSS HTML escaping, and input validators.
   - **`tests/services.test.js` (11 tests):** Product CRUD & unique SKUs; Inventory stock adjustments, negative-stock rejection, and threshold updates; Order automatic deduction, atomic multi-item rollback, duplicate-row stock merging, idempotent single-restoration cancellation, `Completed → Pending` lock, immutable historical order prices after price edits, and deleted-product cancellation safety; Dashboard dynamic revenue excluding cancelled orders; Theme persistence.
   - **`tests/e2eWorkflow.test.js` (3 tests):** Static verification of `index.html` assets and shell DOM IDs, clean runtime ES module import checks across all 8 UI modules, and a full multi-step admin workflow simulation across all domain services.
2. **Syntax & Module Graph Verification**:
   - Checked all modules with `node --check` after each milestone before committing.
3. **Interactive Browser & Responsive Verification**:
   - Served over HTTP (`http://127.0.0.1:4173`) to verify Light/Dark mode persistence, live search focus retention, modal keyboard accessibility (`Escape` / focus return), destructive confirmations, and responsive Desktop / Tablet / Mobile drawer layouts.

---

## 5. Incorrect AI Suggestions & How They Were Handled

### Issue 1 — Event Delegation Leak on Persistent SPA Container (`js/ui/dashboardView.js`)
- **Incorrect Suggestion:** In Milestone 5, the initial generated implementation of `renderDashboardView(container, ...)` called `container.addEventListener('click', ...)` directly on `#app-view`.
- **Why It Was Wrong:** Because `#app-view` is a persistent shell element that survives across route changes, every visit to `#dashboard` would attach an additional `click` listener without removing previous ones—causing duplicate navigations and potential cross-view click interference.
- **How It Was Handled:** Caught during review before committing Milestone 5. Scoped the listener to `const viewRoot = container.querySelector('.view-stack')`, which is destroyed and recreated on every route render so old listeners are automatically garbage-collected, and standardized this pattern across all 5 views.

### Issue 2 — Sticky Action Query Parameters Re-Opening Modals (`js/ui/inventoryView.js`, `js/ui/ordersView.js`)
- **Incorrect Suggestion:** Initial deep-link handling read `params.get('adjust')`, `params.get('orderId')`, and `params.get('action')` to open modals when navigating from the Dashboard, but left those query parameters in `window.location.hash`.
- **Why It Was Wrong:** If the user closed the modal and later refreshed the page (`F5`) or clicked *Reset Demo Data* (which calls `renderCurrentRoute()`), the stale query parameter in the hash caused the modal to pop open again unexpectedly.
- **How It Was Handled:** Added `window.history.replaceState(null, '', '#inventory')` / `'#orders'` right after reading one-shot modal parameters so the hash stays clean without triggering an extra `hashchange` cycle.
