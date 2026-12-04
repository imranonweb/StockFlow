# AI Usage Documentation — StockFlow

This document maintains an honest, milestone-by-milestone record of how AI assistance was used while developing **StockFlow – Smart Inventory & Order Management System**.

---

## 1. Meaningful Prompts Used

1. **Architecture & Master Planning (Milestone 0)**
   > *"Plan StockFlow step by step like a senior developer using strictly HTML5, CSS3, Vanilla JS (ES6+), and LocalStorage. Separate pure business logic from DOM rendering, centralize LocalStorage, enforce all order/inventory invariants, include Dark Mode as a bonus feature, and organize into clean committable milestones."*
2. **Centralized Storage, Seed Data & Validation Layer (Milestone 2)**
   > *"Build a centralized LocalStorage adapter with versioned keys, corruption recovery, explicit write-error propagation, and an injectable backend for unit tests. Add a fictional e-commerce seed dataset, currency/date/SKU formatters, XSS HTML escaping, pure validators, and `node --test` unit tests."*
3. **Pure Business Logic Services & Invariant Enforcement (Milestone 3)**
   > *"Implement the pure domain service layer (`activityService`, `productService`, `inventoryService`, `orderService`, `dashboardService`, `themeService`) with zero DOM coupling. Enforce atomic multi-item stock deduction, duplicate line-item merging, immutable historical order pricing, a strict order status state machine (`Completed` cannot return to `Pending`), idempotent single-restoration cancellation, non-negative stock, and write exhaustive unit tests."*
4. **Shared UI Shell, Accessible Modals/Toasts, SPA Router & Dark Mode (Milestone 4)**
   > *"Build an inline SVG icon helper, accessible toast notification system, Promise-based confirmation & modal manager (with Escape/backdrop dismissal and focus restoration), and a hash-based SPA router in `js/app.js` with deep-link query params, live sidebar low-stock badge updates, mobile drawer controls, demo-data reset confirmation, and live Dark Mode toggling."*
5. **Dashboard & Dynamic Analytics View (Milestone 5)**
   > *"Build `css/views.css` and `js/ui/dashboardView.js` displaying dynamic KPI cards (Total Products, Total Orders, Total Revenue excluding cancelled orders, Stock Alerts), Recent Orders table, Low-Stock & Out-of-Stock alert list with quick restock drill-down, and Top-Selling Products leaderboard with proportional bars and empty states."*
6. **Product Management CRUD, Search, Filter & Sort View (Milestone 6)**
   > *"Build `js/ui/productsView.js` supporting Add/Edit/Delete product workflows, live debounced search without losing input focus, dynamic category filter + `<datalist>` custom category entry, price/stock/name sorting, inline field-level error rendering synced with `validators.js`, confirmation modal before delete, and quick links to Inventory stock adjustment."*
7. **Inventory Management, Thresholds & Adjustment History View (Milestone 7)**
   > *"Build `js/ui/inventoryView.js` with a 4-card stock health summary, filter pill tabs (`All`, `Out of Stock`, `Low Stock`, `In Stock`), debounced search & sort, Increase/Decrease Stock modal with live resulting-stock preview and negative-stock rejection, configurable low-stock threshold modal with live status preview, deep-link support (`?status=...` and `?adjust=<productId>`), and a filterable Stock Adjustment History ledger."*
8. **Order Management, Multi-Item Creation & Lifecycle UI (Milestone 8)**
   > *"Build `js/ui/ordersView.js` with status KPI cards, status filter tabs, debounced search & sort, Create Order modal with dynamic multi-item line builder (live subtotals, grand total, and combined-row stock check), Order Details modal showing immutable snapshotted prices, state-machine status actions (`Completed` locked from returning to `Pending`), confirmed idempotent cancellation, and deep-link support (`?action=new` and `?orderId=...`)."*
9. **Activity Log View & Removal of Placeholder Scaffolding (Milestone 9)**
   > *"Build `js/ui/activityView.js` displaying the chronological audit feed with category filter tabs (`All`, `Orders`, `Inventory`, `Products`, `System`) and live counts, debounced text search, human-readable action labels, relative + exact timestamps, and clickable Order ID drill-down links. Remove temporary `createPendingView` scaffolding from `js/app.js`."*
10. *(Milestone 10 QA and documentation prompt will be logged next.)*

---

## 2. Examples of AI-Generated Code Used

### Milestone 1 — FOUC-Free Theme Boot & CSS Token Architecture
- Used an inline pre-render `<script>` in `index.html` to read `stockflow_v1_theme` from `localStorage` (falling back to `prefers-color-scheme`) and apply `data-theme` to `<html>` before stylesheets paint.
- Structured CSS tokens in `css/tokens.css` using `:root` for the light SaaS default and `[data-theme="dark"]` overrides so all views inherit dark mode automatically without duplicating component styles.

### Milestone 2 — Injectable LocalStorage Adapter & Pure Validators
- `js/data/storage.js` centralizes all `localStorage` access under versioned keys (`stockflow_v1_*`), defensively clones data on read/write, recovers safely from corrupted JSON, and exposes `setStorageBackend()` so unit tests run deterministically in memory.
- `js/utils/validators.js` returns a uniform `{ valid, errors, sanitized }` contract shared by both UI forms and domain services, enforcing strict integer stock/thresholds, case-insensitive unique SKUs, and non-negative stock adjustments.

### Milestone 3 — Atomic Order Creation & Idempotent Cancellation
- `js/services/orderService.js` runs a 3-phase transaction pattern in `createOrder()`: (1) merge duplicate `productId` rows and validate stock for **all** items before mutating anything, (2) build immutable price/SKU/name snapshots and compute rounded totals, and (3) commit products, stock adjustments, orders, and activity logs.
- `cancelOrder()` enforces a dual idempotency guard (`order.status === 'Cancelled' || order.stockRestored === true`) and gracefully skips items whose catalog products were later deleted instead of throwing.

### Milestone 4 — Promise-Based Destructive Confirmation & Hash SPA Router
- `js/ui/modal.js` exposes `confirmAction()` returning a `Promise<boolean>` so destructive flows (`Delete Product`, `Cancel Order`, `Reset Demo Data`) can use clean `const ok = await confirmAction(...)` control flow with full keyboard accessibility (`Escape` close, backdrop click, focus restoration).
- `js/app.js` parses hash routes with query parameters (e.g., `#inventory?status=low_stock`, `#orders?orderId=...`) so cross-view drill-downs from the Dashboard work seamlessly without server-side URL rewrites.

### Milestone 5 — Dashboard View & Zero-Leak Event Delegation
- `js/ui/dashboardView.js` consumes `getDashboardMetrics()` directly with zero duplicated calculation logic, rendering interactive KPI cards, recent orders, low/out-of-stock alerts, and top-selling products with proportional progress bars.
- `css/views.css` introduces responsive 4→2→1 KPI grids and 2→1 dashboard grids using only CSS custom properties so Light and Dark themes stay consistent.

### Milestone 6 — Partial Table Re-Rendering & Inline Validation Binding
- `js/ui/productsView.js` re-renders only `#products-table-region` on debounced search input so the `<input type="search">` preserves cursor position and focus on every keystroke.
- `applyFormErrors(form, result.errors)` maps validator error keys directly to `[name="<field>"]` and `[data-error-for="<field>"]` so service-layer validation errors appear inline with zero duplicated validation logic in the UI.

### Milestone 7 — Live Resulting-Stock Preview & Unified Movement Ledger
- `openAdjustStockModal()` in `js/ui/inventoryView.js` previews `currentStock → nextStock` as the admin types, warns immediately if a decrease would fall below 0, and delegates final enforcement to `inventoryService.adjustStock()`.
- The Stock Adjustment History table unifies all four movement types (`increase`, `decrease`, `order_deduction`, `order_restoration`) with clickable Order ID links back to `#orders?orderId=...`.

### Milestone 8 — Dynamic Multi-Item Order Builder & State-Machine UI
- `openCreateOrderModal()` in `js/ui/ordersView.js` dynamically adds/removes line items, aggregates duplicate product rows in real time to warn on stock shortfalls before submission, and delegates final atomic validation and stock deduction to `orderService.createOrder()`.
- `openOrderDetailsModal()` queries `getAllowedNextStatuses(order.status)` so only legal state transitions are rendered, displays explicit lock banners for terminal `Completed` and `Cancelled` orders, and routes all cancellations through `confirmAction()`.

### Milestone 9 — Chronological Activity Timeline & Cleanup
- `js/ui/activityView.js` renders every product, inventory, order, and system event with category-tinted icons/badges, both relative and exact timestamps, live category counts, and clickable order deep links.
- Removed the temporary `createPendingView()` helper and unused `icon` import from `js/app.js` now that all 5 SPA routes render real production modules.

---

## 3. Modifications Made to AI-Generated Code

- **Prevented SPA Event Listener Accumulation (`js/ui/dashboardView.js`)**: Changed the delegated `click` handler from binding onto the persistent `#app-view` container to binding onto the freshly rendered `.view-stack` child root so switching routes never stacks duplicate listeners.

---

## 4. How Generated Code Was Tested

- **Milestone 1**: Verified HTML semantic structure, CSS token cascade in light/dark themes, and local static rendering checks before committing.
- **Milestone 2**: Executed `node --test tests/storageAndUtils.test.js` — **15/15 unit tests passed** across 4 suites (Storage Layer, Seed Data, Formatters & DOM Utils, Validators), including JSON corruption recovery, simulated `QuotaExceededError` handling, XSS escaping, IEEE-754 currency rounding, duplicate SKU rejection, and negative-stock rejection.
- **Milestone 3**: Executed `node --test tests/storageAndUtils.test.js tests/services.test.js` — **26/26 unit tests passed** across 8 suites (185ms), explicitly proving: automatic stock deduction, atomic rollback on insufficient stock (including duplicate product rows), idempotent single-restoration cancellation, `Completed → Pending` lock, immutable historical order pricing after product price edits, non-negative stock guard, deleted-product cancellation safety, and dynamic dashboard analytics.
- **Milestone 4**: Verified syntax of `js/ui/icons.js`, `js/ui/toast.js`, `js/ui/modal.js`, and `js/app.js` with `node --check`, and re-ran the full unit test suite (**26/26 passed**).
- **Milestone 5**: Verified `js/ui/dashboardView.js` and `js/app.js` with `node --check`, reviewed DOM event scoping to ensure zero listener leaks across route switches, and re-ran the unit test suite (**26/26 passed**).
- **Milestone 6**: Verified `js/ui/productsView.js` and `js/app.js` with `node --check` and re-ran the unit test suite (**26/26 passed**).
- **Milestone 7**: Verified `js/ui/inventoryView.js` and `js/app.js` with `node --check` and re-ran the unit test suite (**26/26 passed**).
- **Milestone 8**: Verified `js/ui/ordersView.js` and `js/app.js` with `node --check` and re-ran the unit test suite (**26/26 passed**).
- **Milestone 9**: Verified `js/ui/activityView.js` and `js/app.js` with `node --check` and re-ran the unit test suite (**26/26 passed**).
- *(Live browser E2E, responsive, and LocalStorage persistence QA will be recorded in Milestone 10.)*

---

## 5. Incorrect AI Suggestion & How It Was Handled

1. **Event Delegation Leak on Persistent SPA Outlet (Milestone 5)**
   - **What went wrong:** The initial generated code in `js/ui/dashboardView.js` attached `container.addEventListener('click', ...)` directly to `#app-view`, which persists across route transitions. Repeatedly navigating away from and back to `#dashboard` would stack duplicate click handlers and fire stale handlers on other views.
   - **How it was handled:** Refactored the handler to attach to `container.querySelector('.view-stack')`—a fresh DOM node replaced on every route render so previous listeners are automatically garbage-collected—and adopted this pattern as a rule for all remaining views (`products`, `inventory`, `orders`, `activity`).
