# AI Usage Documentation — StockFlow

This document records how AI coding assistance was used to design, implement, review, and test **StockFlow – Smart Inventory & Order Management System** in accordance with the assessment guidelines.

---

## 1. Meaningful Prompts Used

### Master Planning Prompt (Project Architecture & Plan)
Used upfront to design the complete modular SPA architecture, data models, critical business rules, and milestone breakdown before writing code:

```markdown
# StockFlow — Project Development Instructions

You are working on StockFlow, a Smart Inventory & Order Management System for a Full-stack Developer Internship technical assessment.

## Mandatory technology restrictions
- HTML5
- CSS3
- Vanilla JavaScript (ES6+)
- LocalStorage
- Git and GitHub

Do NOT use React, Next.js, Vue, TypeScript, backend servers, databases or frontend frameworks.

## Architecture
- Build a single-page application.
- Use modular JavaScript files.
- Separate business logic from DOM manipulation.
- Centralize LocalStorage operations.
- Use a consistent data model across all modules.
- Implement reusable utilities and validation.
- Use semantic HTML and responsive CSS.

## Functional requirements
1. Dashboard: dynamic statistics, revenue, recent orders, top-selling products and low-stock products.
2. Products: CRUD, search, category filtering, sorting and validation.
3. Inventory: stock adjustments, configurable thresholds, low-stock detection and adjustment history.
4. Orders: creation, details, searching, filtering, status updates and cancellation.
5. Activity log: timestamped descriptions of important actions.

## Critical business rules
- Orders automatically deduct stock.
- Insufficient stock must prevent order creation.
- Cancellation restores stock exactly once.
- Completed orders cannot return to Pending.
- Stock must never become negative.
- Existing order prices must not change when product prices are updated.

## Design direction
Create a professional, clean SaaS dashboard:
- Light theme
- White and subtle neutral surfaces
- Clear typography
- Professional sidebar navigation
- Consistent spacing and components
- Responsive desktop, tablet and mobile layouts
- Accessible forms and controls

## Development rules
- Inspect existing files before modifying them.
- Never overwrite working modules unnecessarily.
- Do not use placeholder functionality for required features.
- Do not silently ignore errors.
- Test business logic and edge cases.
- Maintain consistent module interfaces.
- Keep code readable and explainable.
- Make meaningful Git commits after completed milestones.

## AI_USAGE.md
Maintain an honest record of AI prompts, generated code, modifications, testing and incorrect suggestions.

## Working procedure
Before each task:
1. Explain the implementation plan.
2. Identify files to create or modify.
3. Identify dependencies and interfaces.
4. Implement only the assigned task.
5. Run relevant tests.
6. Report changed files, test results and outstanding issues.

Do not claim completion without verification.

The assessment PDF is the ultimate source of truth. Prioritize functional correctness over visual perfection.
```

### Step-by-Step Implementation Prompts

1. **Centralized Storage, Seed Data & Validators**
   > *"Build a centralized LocalStorage adapter (`js/data/storage.js`) with versioned keys, corrupted-JSON recovery, explicit write-error propagation, and an injectable backend for unit tests. Add a fictional sample dataset (`js/data/seed.js`), currency/date/SKU formatters, XSS HTML escaping, pure input validators, and `node --test` unit tests."*

2. **Pure Business Logic Services & Invariant Enforcement**
   > *"Implement DOM-free domain services (`activityService`, `productService`, `inventoryService`, `orderService`, `dashboardService`, `themeService`). Enforce atomic multi-item stock validation, duplicate line-item merging, immutable order price snapshots, an order status state machine (`Completed` cannot return to `Pending`), idempotent single-restoration cancellation, non-negative stock, and write unit tests for every rule."*

3. **Shared UI Shell, Modals/Toasts, SPA Router & Dark Mode**
   > *"Build inline SVG icons, accessible toast notifications, Promise-based confirmation & modal dialogs (`Escape`/backdrop close and focus restoration), and a hash-based SPA router (`js/app.js`) with deep-link query params, live sidebar low-stock badge, mobile drawer, demo reset, and Dark Mode toggling."*

4. **Dashboard, Products, Inventory, Orders & Activity Views**
   > *"Implement the five SPA views (`dashboardView`, `productsView`, `inventoryView`, `ordersView`, `activityView`) using partial DOM updates so search inputs keep focus, inline form error binding from `validators.js`, live stock/total previews, and confirmation dialogs before destructive actions."*

5. **End-to-End Verification & Documentation**
   > *"Audit deep-link URL state cleanup, write end-to-end workflow and shell integrity tests (`tests/e2eWorkflow.test.js`), and finalize `README.md` and `AI_USAGE.md`."*

---

## 2. Examples of AI-Generated Code Used

### Example 1 — FOUC-Free Pre-Render Theme Initialization (`index.html`)
Applied synchronously in `<head>` so reloading in Dark Mode sets `data-theme="dark"` before CSS renders:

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

### Example 2 — Atomic Multi-Item Stock Pre-Flight Check (`js/services/orderService.js`)
Consolidates duplicate product rows first and validates stock for **every** item before mutating any inventory:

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

### Example 3 — Promise-Based Destructive Confirmation (`js/ui/modal.js`)
Used before deleting products, cancelling orders, or resetting demo data:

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

1. **Scoped Event Delegation to View Roots (`js/ui/*.js`):** Changed delegated `click` listeners from the persistent `#app-view` outlet to the freshly mounted `.view-stack` child node so route switches automatically tear down old listeners.
2. **One-Shot Deep-Link Cleanup (`js/ui/inventoryView.js`, `js/ui/ordersView.js`):** Added `window.history.replaceState(...)` after consuming `?adjust=`, `?orderId=`, or `?action=new` so refreshing or resetting demo data does not reopen stale modals.
3. **Direct Product Stock-Edit Ledger Sync (`js/services/productService.js`):** Updated `updateProduct()` to record a `StockAdjustment` entry whenever stock changes inside the Product Edit modal, keeping adjustment history consistent.
4. **Status-Update Cancellation Guard (`js/services/orderService.js`):** Routed `updateOrderStatus(orderId, 'Cancelled')` directly through `cancelOrder(orderId)` so no status update path can bypass single-restoration stock recovery.

---

## 4. How Generated Code Was Tested

- **Automated Unit & Integration Suite (`node --test` — 34/34 passing):**
  - `tests/storageAndUtils.test.js` (15 tests): LocalStorage cloning, corrupted JSON recovery, `QuotaExceededError` handling, seed idempotency, IEEE-754 currency rounding, SKU normalization, XSS escaping, and validators.
  - `tests/services.test.js` (11 tests): Product CRUD & SKU uniqueness, negative-stock guard, threshold updates, atomic order stock deduction, duplicate-row consolidation, single-restoration cancellation, `Completed → Pending` lock, immutable historical order prices, deleted-product cancellation safety, dynamic revenue excluding cancelled orders, and theme persistence.
  - `tests/e2eWorkflow.test.js` (3 tests): Verified `index.html` asset links and required DOM shell IDs, imported all 8 UI ES modules, and executed an end-to-end multi-module workflow across all services.
  - `tests/bonusFeatures.test.js` (5 tests): Verified RFC-4180 CSV escaping/parsing and formula-injection guards, Smart Low-Stock Alert severity & reorder quantity calculations, CSV exports (Products, Inventory Ledger, Orders, Template), and CSV product import validation including catalog + in-file duplicate SKU detection.
- **Syntax Verification:** Ran `node --check` on all JavaScript modules across milestones.

---

## 5. Incorrect AI Suggestions & How They Were Handled

1. **Event Delegation Leak on Persistent SPA Container (`js/ui/dashboardView.js`)**
   - **Incorrect Suggestion:** Initial generated code bound `container.addEventListener('click', ...)` onto `#app-view`, which stays mounted across route changes.
   - **Why It Was Wrong:** Navigating back and forth between views would stack duplicate click handlers on `#app-view` and fire stale listeners on other routes.
   - **Fix:** Bound listeners to the freshly rendered `.view-stack` element instead, ensuring old listeners are garbage-collected on every route change.

2. **Sticky Query Parameters Re-Opening Modals (`js/ui/inventoryView.js`, `js/ui/ordersView.js`)**
   - **Incorrect Suggestion:** Initial deep-link handling opened modals from `?adjust=`, `?orderId=`, and `?action=new` without clearing the URL hash afterward.
   - **Why It Was Wrong:** Refreshing the page or clicking *Reset Demo Data* re-triggered the modal even after the user closed it.
   - **Fix:** Used `window.history.replaceState(null, '', '#inventory')` / `'#orders'` immediately after consuming one-shot query parameters.

3. **CSS Cascade Order Forcing Mobile Button Visibility on Desktop (`index.html`, `css/layout.css`)**
   - **Incorrect Suggestion:** `index.html` initially loaded `css/layout.css` before `css/components.css`.
   - **Why It Was Wrong:** `.btn { display: inline-flex; }` in `components.css` had equal specificity and loaded later than `.sidebar-open-btn { display: none; }` in `layout.css`, causing the mobile hamburger button to appear on desktop and dim the screen when clicked.
   - **Fix:** Reordered stylesheets so `components.css` loads before `layout.css`, removed the redundant drawer toggle/backdrop, and switched tablet/mobile (`<= 900px`) cleanly to the bottom navigation bar.
