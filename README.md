# StockFlow — Smart Inventory & Order Management System

A responsive Single-Page Application (SPA) for managing e-commerce products, warehouse inventory, customer orders, and system activity—built strictly with **HTML5**, **CSS3**, **Vanilla JavaScript (ES6+ Modules)**, and **LocalStorage**.

---

## Live Demo & Repository

- **Live Deployment:** https://stockflow-ten-gold.vercel.app/
- **GitHub Repository:** [imranonweb/StockFlow](https://github.com/imranonweb/StockFlow)

---

## Implemented Modules & Features

- **Dashboard:** Dynamic KPIs (total products, total orders, total revenue excluding cancelled orders, stock alerts), recent orders, low-stock/out-of-stock products with quick restock, and top-selling products.
- **Product Management:** Add, edit, and delete products (with confirmation), live search, category filtering, price/stock/name sorting, and inline validation (unique SKU, positive price, non-negative stock/threshold).
- **Inventory Management:** Stock status filtering (`In Stock`, `Low Stock`, `Out of Stock`), increase/decrease stock adjustments with non-negative enforcement, configurable low-stock thresholds, and stock adjustment history.
- **Order Management:** Multi-item order creation with live stock checks and automatic stock deduction, order details with snapshotted unit prices, state-machine status updates (`Pending → Processing → Completed`), and single-restoration cancellation with confirmation.
- **Activity Log:** Timestamped audit trail across product, inventory, and order actions with category filters and search.
- **Bonus Features (All 4 Implemented):**
  - **Dark Mode:** Light/dark theme toggle persisted in `localStorage` via CSS custom properties.
  - **Smart Low-Stock Alerts:** Risk-ranked alerts (`Critical`, `High Risk`, `Low Stock`) combining thresholds and recent order velocity with 1-click suggested restock quantities.
  - **CSV Export for Reports:** RFC-4180 CSV export for Products, Inventory Adjustment History, and Orders (with Excel UTF-8 BOM and formula-injection guards).
  - **CSV Product Import:** File upload or paste import with downloadable sample template, live row-by-row validation preview, and in-file + catalog duplicate SKU detection.

---

## Enforced Business Rules

1. Creating an order atomically validates all line items and automatically deducts product stock.
2. Insufficient stock prevents order creation with zero partial stock changes.
3. Cancelling an order restores its stock **exactly once** (idempotent).
4. `Completed` orders cannot return to `Pending` or be cancelled.
5. Product stock can never become negative.
6. Updating a product's price does not alter existing order prices or totals.

---

## Project Structure

```text
StockFlow/
├── index.html                    # SPA shell & theme boot script
├── AI_USAGE.md                   # AI prompts, code examples, edits, tests & fixes
├── README.md                     # Setup, architecture & screenshots
├── css/                          # tokens.css, base.css, layout.css, components.css, views.css
├── js/
│   ├── app.js                    # Hash SPA router & global shell wiring
│   ├── data/                     # storage.js (LocalStorage adapter), seed.js
│   ├── utils/                    # dom.js (XSS escape), formatters.js, validators.js, csv.js
│   ├── services/                 # Pure business logic (product, inventory, order, dashboard, activity, alert, csv, theme)
│   └── ui/                       # Modular DOM views, modal, toast & inline SVG icons
└── tests/                        # Node native test runner suite (34 tests)
```

---

## Local Setup Instructions

StockFlow uses native ES Modules (`<script type="module">`), so serve it over HTTP rather than opening `index.html` via `file://`.

1. **Clone the repository:**
   ```bash
   git clone https://github.com/imranonweb/StockFlow.git
   cd StockFlow
   ```
2. **Start a local static server (pick any one):**
   - **VS Code Live Server:** Right-click `index.html` → *Open with Live Server*
   - **Node.js:** `npx serve .`
   - **Python 3:** `python -m http.server 8000`
3. Open the local URL (e.g., `http://localhost:8000`) in your browser.

### Run Automated Tests (Node.js 20+)
```bash
node --test tests/storageAndUtils.test.js tests/services.test.js tests/e2eWorkflow.test.js tests/bonusFeatures.test.js
```
