# StockFlow — Smart Inventory & Order Management System

StockFlow is a clean, modular Single-Page Application (SPA) built for internal e-commerce inventory and order operations. Admins can manage product catalogs, control warehouse stock levels and low-stock thresholds, fulfill or cancel customer orders under strict business invariants, audit historical movements, and monitor dynamic revenue analytics—all persisted locally in the browser.

Built strictly with **HTML5**, **CSS3**, **Vanilla JavaScript (ES6+ Modules)**, and **LocalStorage**—with zero frontend frameworks, zero backend dependencies, and zero build tools.

---

## Live Demo & Repository

- **Live Deployment:** *(Add your GitHub Pages / Netlify / Vercel URL here before submission)*
- **GitHub Repository:** *(Add your GitHub repository URL here before submission)*

---

## Key Features

### 1. Dashboard & Dynamic Analytics
- **Dynamic KPI Cards:** Real-time Total Products, Total Orders (broken down by status), Total Revenue (excluding cancelled orders, with a confirmed `Completed` revenue sub-metric), and Stock Alerts (`Out of Stock` + `Low Stock`).
- **Recent Orders:** Latest customer orders with status badges and one-click drill-down to Order Details.
- **Low-Stock & Out-of-Stock Alerts:** Surfaces items at or below their configured threshold with a direct **Restock** shortcut into Inventory Management.
- **Top-Selling Products:** Dynamically ranked by units sold and revenue across non-cancelled orders with proportional share bars.

### 2. Product Management
- **Full CRUD:** Add, edit, and delete products (protected by a destructive-action confirmation dialog).
- **Live Search, Filtering & Sorting:** Debounced search (by name, SKU, or category) without losing input focus, dynamic category filter + custom category `<datalist>`, and sorting by Name, Price, Stock, or Newest.
- **Strict Validation:** Enforces non-empty fields, case-insensitive SKU uniqueness (auto-normalized to uppercase), positive currency pricing, and non-negative integer stock and thresholds with inline field-level error feedback.

### 3. Inventory Management
- **Stock Health Overview:** Instant summary of Total Units, In Stock, Low Stock, and Out of Stock SKUs with pill filter tabs.
- **Increase / Decrease Stock:** Modal with live `Current → Resulting Stock` preview, mandatory adjustment reason (`Supplier Restock`, `Damaged / Defective`, `Customer Return`, etc.), optional notes, and strict **non-negative stock enforcement**.
- **Configurable Thresholds:** Per-product low-stock alert thresholds with live status projection.
- **Unified Stock Adjustment History:** Chronological ledger of manual increases, manual decreases, automatic order deductions, and order cancellation restorations with clickable Order ID links.

### 4. Order Management
- **Multi-Item Order Creation:** Select multiple products with live unit prices, available stock indicators, combined-row stock sufficiency checks, and live grand totals.
- **Order Details & Price Immutability:** Displays customer info, timestamps, notes, and **snapshotted unit prices** captured at creation time.
- **Finite State Machine Lifecycle:** Supports valid status transitions (`Pending → Processing → Completed`) while locking terminal states.
- **Confirmed Idempotent Cancellation:** Restores product stock after explicit confirmation and prevents duplicate stock restoration.

### 5. Activity Log
- **Complete Audit Trail:** Automatically records timestamped descriptions for product creation/updates/deletions, manual stock adjustments, threshold updates, order creation, status updates, and cancellations.
- **Search & Category Filters:** Filter by `Orders`, `Inventory`, `Products`, or `System` with live counts and text search.

### 6. UI/UX & Bonus Features
- **Dark Mode (Bonus Feature):** FOUC-free Light & Dark theme system powered by CSS Custom Properties (`[data-theme="dark"]`), persisted in `localStorage` with OS `prefers-color-scheme` fallback.
- **Responsive SaaS Layout:** Persistent desktop sidebar, tablet grid adaptation, and off-canvas mobile drawer (`<= 860px`).
- **Accessible Controls:** Semantic landmarks, keyboard `Escape` and backdrop modal dismissal, focus restoration, `aria-live` toast notifications, loading skeletons, and empty states.
- **Demo Data Reset:** One-click sample data restoration (with confirmation) for effortless evaluation.

---

## Enforced Business Rules

All critical invariants are enforced in the pure domain service layer (`js/services/`), independent of the DOM:

1. **Automatic Atomic Stock Deduction:** `orderService.createOrder()` consolidates duplicate product rows and verifies sufficient stock across **all** line items before mutating any product—preventing partial stock deductions when an item fails validation.
2. **Insufficient Stock Blocks Order Creation:** Orders requesting more units than available (including `0`-stock items or split duplicate rows) are rejected cleanly.
3. **Single-Restoration Order Cancellation (Idempotent):** `orderService.cancelOrder()` restores stock once and sets both `status = 'Cancelled'` and `stockRestored = true`. Repeated cancellation attempts (including via `updateOrderStatus`) are rejected without restoring stock again.
4. **Completed Orders Cannot Return to Pending:** `ALLOWED_TRANSITIONS` treats `Completed` and `Cancelled` as terminal states—blocking backward transitions to `Pending` or `Processing`.
5. **Non-Negative Stock Guarantee:** Validated in both `validators.js` and `inventoryService.adjustStock()` / `orderService.createOrder()` so product stock can never drop below `0`.
6. **Immutable Historical Order Pricing:** Each order line snapshots `unitPrice`, `lineTotal`, `productName`, and `productSku` at creation time. Editing a product's price or deleting it from the catalog never alters historical orders or past revenue.

---

## Project Architecture

```text
StockFlow/
├── index.html                    # Semantic SPA shell & FOUC-free theme boot script
├── AI_USAGE.md                   # Transparent record of AI prompts, edits, tests & bug catches
├── README.md                     # Setup, architecture & verification documentation
├── css/
│   ├── tokens.css                # Light & Dark CSS custom properties, spacing & typography
│   ├── base.css                  # Reset, focus rings, tabular numerals & utilities
│   ├── layout.css                # Desktop sidebar, sticky topbar & mobile drawer
│   ├── components.css            # Cards, buttons, badges, forms, tables, modals & toasts
│   └── views.css                 # KPI grids, leaderboard bars, order builder & activity feed
├── js/
│   ├── app.js                    # Hash SPA router, global event wiring & theme controller
│   ├── data/
│   │   ├── storage.js            # Centralized versioned LocalStorage adapter (stockflow_v1_*)
│   │   └── seed.js               # Fictional sample dataset, first-run seeding & demo reset
│   ├── utils/
│   │   ├── dom.js                # XSS HTML escaping (escapeHtml), selectors & debounce
│   │   ├── formatters.js         # IEEE-754 safe currency rounding, dates, SKUs & IDs
│   │   └── validators.js         # Shared { valid, errors, sanitized } input validators
│   ├── services/                 # Pure business logic (zero DOM access)
│   │   ├── activityService.js    # Bounded chronological audit log
│   │   ├── productService.js     # Product CRUD, SKU uniqueness, search, filter & sort
│   │   ├── inventoryService.js   # Stock adjustments, non-negative guard, thresholds & ledger
│   │   ├── orderService.js       # Atomic order creation, state machine & cancellation
│   │   ├── dashboardService.js   # Dynamic KPIs, revenue & top-selling product aggregation
│   │   └── themeService.js       # Light / Dark mode persistence
│   └── ui/                       # DOM rendering & user interaction handlers
│       ├── icons.js              # Offline-safe inline SVG icon set
│       ├── toast.js              # Accessible toast notifications
│       ├── modal.js              # Accessible modal & Promise-based confirmation dialog
│       ├── dashboardView.js      # Dashboard & analytics view
│       ├── productsView.js       # Product catalog view
│       ├── inventoryView.js      # Inventory & adjustment history view
│       ├── ordersView.js         # Order management view
│       └── activityView.js       # Activity log view
└── tests/                        # Zero-dependency automated tests (Node native test runner)
    ├── helpers.js                # In-memory Web Storage mock & quota simulator
    ├── storageAndUtils.test.js   # Storage resilience, seed, formatter & validator tests
    ├── services.test.js          # Unit tests for all 6 critical business rules
    └── e2eWorkflow.test.js       # End-to-end multi-module workflow & shell integrity tests
```

---

## Local Setup Instructions

Because StockFlow uses native browser ES Modules (`<script type="module">`), open it through any local static HTTP server rather than double-clicking `index.html` over `file://` (browsers block ES module imports on `file://` due to CORS policy).

### 1. Clone the repository
```bash
git clone <your-repo-url>
cd StockFlow
```

### 2. Start any static HTTP server (choose one)

**Option A — VS Code Live Server Extension:**
Right-click `index.html` and select **"Open with Live Server"**.

**Option B — Node.js (`npx serve`):**
```bash
npx serve .
```

**Option C — Python 3:**
```bash
python -m http.server 8000
```
Then open `http://localhost:8000` in your browser.

---

## Running Automated Tests

StockFlow includes a zero-dependency automated test suite built on Node's native test runner (`node:test`, Node.js 20+):

```bash
node --test tests/storageAndUtils.test.js tests/services.test.js tests/e2eWorkflow.test.js
```

---

## Deployment (GitHub Pages / Netlify / Vercel)

No build step is required:
- **GitHub Pages:** Push to `main` → *Settings → Pages → Source: Deploy from a branch (`main` / `/root`)*.
- **Netlify / Vercel:** Import the repository with **Build Command:** *(empty)* and **Output Directory:** `.`.

---

## Screenshots

*(Add screenshots of your running application before submitting, e.g., `screenshots/dashboard-light.png`, `screenshots/dashboard-dark.png`, `screenshots/inventory.png`, `screenshots/orders.png`, `screenshots/mobile-drawer.png`.)*
