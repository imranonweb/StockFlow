# AI Usage Documentation — StockFlow

This document maintains an honest, milestone-by-milestone record of how AI assistance was used while developing **StockFlow – Smart Inventory & Order Management System**.

---

## 1. Meaningful Prompts Used

1. **Architecture & Master Planning (Milestone 0)**
   > *"Plan StockFlow step by step like a senior developer using strictly HTML5, CSS3, Vanilla JS (ES6+), and LocalStorage. Separate pure business logic from DOM rendering, centralize LocalStorage, enforce all order/inventory invariants, include Dark Mode as a bonus feature, and organize into clean committable milestones."*
2. **Centralized Storage, Seed Data & Validation Layer (Milestone 2)**
   > *"Build a centralized LocalStorage adapter with versioned keys, corruption recovery, explicit write-error propagation, and an injectable backend for unit tests. Add a fictional e-commerce seed dataset, currency/date/SKU formatters, XSS HTML escaping, pure validators, and `node --test` unit tests."*
3. *(Additional prompts will be logged as Milestones 3–10 are implemented.)*

---

## 2. Examples of AI-Generated Code Used

### Milestone 1 — FOUC-Free Theme Boot & CSS Token Architecture
- Used an inline pre-render `<script>` in `index.html` to read `stockflow_v1_theme` from `localStorage` (falling back to `prefers-color-scheme`) and apply `data-theme` to `<html>` before stylesheets paint.
- Structured CSS tokens in `css/tokens.css` using `:root` for the light SaaS default and `[data-theme="dark"]` overrides so all views inherit dark mode automatically without duplicating component styles.

### Milestone 2 — Injectable LocalStorage Adapter & Pure Validators
- `js/data/storage.js` centralizes all `localStorage` access under versioned keys (`stockflow_v1_*`), defensively clones data on read/write, recovers safely from corrupted JSON, and exposes `setStorageBackend()` so unit tests run deterministically in memory.
- `js/utils/validators.js` returns a uniform `{ valid, errors, sanitized }` contract shared by both UI forms and domain services, enforcing strict integer stock/thresholds, case-insensitive unique SKUs, and non-negative stock adjustments.

---

## 3. Modifications Made to AI-Generated Code

- *(Will be updated as code is reviewed, customized, and refined across milestones.)*

---

## 4. How Generated Code Was Tested

- **Milestone 1**: Verified HTML semantic structure, CSS token cascade in light/dark themes, and local static rendering checks before committing.
- **Milestone 2**: Executed `node --test tests/storageAndUtils.test.js` — **15/15 unit tests passed** across 4 suites (Storage Layer, Seed Data, Formatters & DOM Utils, Validators), including JSON corruption recovery, simulated `QuotaExceededError` handling, XSS escaping, IEEE-754 currency rounding, duplicate SKU rejection, and negative-stock rejection.
- *(Additional service tests and browser QA findings will be recorded in Milestones 3–10.)*

---

## 5. Incorrect AI Suggestion & How It Was Handled

- *(Will be honestly documented whenever an AI mistake, edge-case bug, or flawed assumption is caught during development and testing.)*
