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
4. *(Additional prompts will be logged as Milestones 4–10 are implemented.)*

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

---

## 3. Modifications Made to AI-Generated Code

- *(Will be updated as code is reviewed, customized, and refined across milestones.)*

---

## 4. How Generated Code Was Tested

- **Milestone 1**: Verified HTML semantic structure, CSS token cascade in light/dark themes, and local static rendering checks before committing.
- **Milestone 2**: Executed `node --test tests/storageAndUtils.test.js` — **15/15 unit tests passed** across 4 suites (Storage Layer, Seed Data, Formatters & DOM Utils, Validators), including JSON corruption recovery, simulated `QuotaExceededError` handling, XSS escaping, IEEE-754 currency rounding, duplicate SKU rejection, and negative-stock rejection.
- **Milestone 3**: Executed `node --test tests/storageAndUtils.test.js tests/services.test.js` — **26/26 unit tests passed** across 8 suites (185ms), explicitly proving: automatic stock deduction, atomic rollback on insufficient stock (including duplicate product rows), idempotent single-restoration cancellation, `Completed → Pending` lock, immutable historical order pricing after product price edits, non-negative stock guard, deleted-product cancellation safety, and dynamic dashboard analytics.
- *(Browser UI/E2E verification will be recorded in Milestones 4–10.)*

---

## 5. Incorrect AI Suggestion & How It Was Handled

- *(Will be honestly documented whenever an AI mistake, edge-case bug, or flawed assumption is caught during development and testing.)*
