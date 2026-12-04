/**
 * Inventory Management View (20 Marks).
 *
 * Features:
 *  - Live inventory KPI summary (Total Units, In Stock, Low Stock, Out of Stock)
 *  - Status filter tabs, debounced search, and stock sorting
 *  - Increase / Decrease Stock modal with live resulting-stock preview & non-negative guard
 *  - Configurable Low-Stock Threshold modal with live status preview
 *  - Filterable Stock Adjustment History (manual + order deductions + order restorations)
 */

import {
  STOCK_STATUS,
  ADJUSTMENT_REASONS,
  getStockStatus,
  getInventorySummary,
  queryInventory,
  adjustStock,
  updateThreshold,
  getAdjustmentHistory,
} from '../services/inventoryService.js';
import { getProductById } from '../services/productService.js';
import { getSmartLowStockAlerts, ALERT_SEVERITY } from '../services/alertService.js';
import { exportInventoryHistoryCsv } from '../services/csvService.js';
import { downloadCsvFile } from '../utils/csv.js';
import { escapeHtml, debounce } from '../utils/dom.js';
import { formatDateTime, formatRelativeTime } from '../utils/formatters.js';
import { icon } from './icons.js';
import { openModal } from './modal.js';
import { toastSuccess, toastError } from './toast.js';

const viewState = {
  search: '',
  status: 'all',
  sortBy: 'stock_asc',
  historyType: 'all',
  historySearch: '',
};

/**
 * Render semantic stock status badge.
 * @param {string} status
 */
function renderStockStatusBadge(status) {
  if (status === STOCK_STATUS.OUT_OF_STOCK) {
    return '<span class="badge badge-danger">Out of Stock</span>';
  }
  if (status === STOCK_STATUS.LOW_STOCK) {
    return '<span class="badge badge-warning">Low Stock</span>';
  }
  return '<span class="badge badge-success">In Stock</span>';
}

/**
 * Render badge for stock adjustment movement type.
 * @param {string} type
 */
function renderMovementBadge(type) {
  switch (type) {
    case 'increase':
      return '<span class="badge badge-success">Manual Increase</span>';
    case 'decrease':
      return '<span class="badge badge-warning">Manual Decrease</span>';
    case 'order_deduction':
      return '<span class="badge badge-info">Order Deduction</span>';
    case 'order_restoration':
      return '<span class="badge badge-primary">Order Restoration</span>';
    default:
      return `<span class="badge badge-neutral">${escapeHtml(type)}</span>`;
  }
}

/**
 * Apply inline errors to a modal form.
 * @param {HTMLFormElement} form
 * @param {Record<string, string>} errors
 */
function applyFormErrors(form, errors = {}) {
  for (const el of form.querySelectorAll('.is-invalid')) {
    el.classList.remove('is-invalid');
  }
  for (const errEl of form.querySelectorAll('[data-error-for]')) {
    errEl.textContent = '';
  }

  for (const [field, message] of Object.entries(errors)) {
    const input = form.querySelector(`[name="${field}"]`);
    const errEl = form.querySelector(`[data-error-for="${field}"]`);
    if (input) input.classList.add('is-invalid');
    if (errEl) errEl.textContent = message;
  }
}

/**
 * Open the Increase / Decrease Stock modal with live resulting-stock preview.
 * @param {object} product
 * @param {() => void} onUpdated
 */
function openAdjustStockModal(product, onUpdated, suggestedQty = 1) {
  const initialQty = Number.isInteger(Number(suggestedQty)) && Number(suggestedQty) >= 1
    ? Number(suggestedQty)
    : 1;

  const bodyHtml = `
    <div style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--color-bg-subtle); border: 1px solid var(--color-border); margin-bottom: var(--space-4);">
      <div style="min-width: 0;">
        <div style="font-weight: 600; color: var(--color-text-primary);">${escapeHtml(product.name)}</div>
        <div class="text-muted text-mono" style="margin-top: 2px;">${escapeHtml(product.sku)} · Threshold: ${product.lowStockThreshold}</div>
      </div>
      <div class="text-right">
        <div class="text-muted" style="font-size: var(--text-xs);">Current Stock</div>
        <div class="tabular-nums" style="font-size: var(--text-xl); font-weight: 700;">${product.stock}</div>
      </div>
    </div>

    <form id="adjust-stock-form" novalidate>
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label" for="adj-type">Adjustment Type <span class="required-mark">*</span></label>
          <select id="adj-type" name="type" class="form-select">
            <option value="increase" selected>Increase Stock (+)</option>
            <option value="decrease" ${product.stock === 0 ? 'disabled' : ''}>Decrease Stock (−)${product.stock === 0 ? ' (0 available)' : ''}</option>
          </select>
          <span class="form-error" data-error-for="type"></span>
        </div>

        <div class="form-group">
          <label class="form-label" for="adj-qty">Quantity <span class="required-mark">*</span></label>
          <input
            id="adj-qty"
            name="quantity"
            type="number"
            step="1"
            min="1"
            inputmode="numeric"
            class="form-input tabular-nums"
            placeholder="e.g., 10"
            value="${initialQty}"
            required
          />
          <span class="form-error" data-error-for="quantity"></span>
        </div>

        <div class="form-group form-group-full">
          <div id="adj-preview-box" style="padding: 0.6rem 0.85rem; border-radius: var(--radius-md); border: 1px solid var(--color-border); background: var(--color-bg-subtle); font-size: var(--text-sm); display: flex; justify-content: space-between; align-items: center;">
            <span class="text-secondary">Resulting Stock Preview</span>
            <strong id="adj-preview-value" class="tabular-nums">${product.stock} → ${product.stock + initialQty}</strong>
          </div>
        </div>

        <div class="form-group form-group-full">
          <label class="form-label" for="adj-reason">Reason <span class="required-mark">*</span></label>
          <select id="adj-reason" name="reason" class="form-select" required>
            ${ADJUSTMENT_REASONS.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('')}
          </select>
          <span class="form-error" data-error-for="reason"></span>
        </div>

        <div class="form-group form-group-full">
          <label class="form-label" for="adj-note">Optional Note</label>
          <textarea
            id="adj-note"
            name="note"
            class="form-textarea"
            placeholder="e.g., Supplier invoice #PO-1042 or physical count note"
          ></textarea>
          <span class="form-error" data-error-for="note"></span>
        </div>
      </div>
    </form>
  `;

  const footerHtml = `
    <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
    <button type="submit" form="adjust-stock-form" class="btn btn-primary">Apply Adjustment</button>
  `;

  openModal({
    title: 'Adjust Inventory Stock',
    size: 'md',
    bodyHtml,
    footerHtml,
    onMount: (modalEl, close) => {
      const form = modalEl.querySelector('#adjust-stock-form');
      const typeSelect = modalEl.querySelector('#adj-type');
      const qtyInput = modalEl.querySelector('#adj-qty');
      const previewValue = modalEl.querySelector('#adj-preview-value');
      const previewBox = modalEl.querySelector('#adj-preview-box');

      const updatePreview = () => {
        if (!typeSelect || !qtyInput || !previewValue || !previewBox) return;
        const qty = Number(qtyInput.value);
        if (!Number.isInteger(qty) || qty < 1) {
          previewValue.textContent = 'Enter a whole number ≥ 1';
          previewValue.style.color = 'var(--color-text-muted)';
          previewBox.style.borderColor = 'var(--color-border)';
          return;
        }
        const delta = typeSelect.value === 'decrease' ? -qty : qty;
        const nextStock = product.stock + delta;
        if (nextStock < 0) {
          previewValue.textContent = `${product.stock} → ${nextStock} (Invalid: cannot be negative)`;
          previewValue.style.color = 'var(--color-danger)';
          previewBox.style.borderColor = 'var(--color-danger-border)';
        } else {
          previewValue.textContent = `${product.stock} → ${nextStock} units`;
          previewValue.style.color = delta > 0 ? 'var(--color-success)' : 'var(--color-warning)';
          previewBox.style.borderColor = 'var(--color-border)';
        }
      };

      typeSelect?.addEventListener('change', updatePreview);
      qtyInput?.addEventListener('input', updatePreview);
      updatePreview();

      form?.addEventListener('submit', (event) => {
        event.preventDefault();
        const formData = new FormData(form);
        try {
          const result = adjustStock(product.id, {
            type: formData.get('type'),
            quantity: formData.get('quantity'),
            reason: formData.get('reason'),
            note: formData.get('note'),
          });

          if (!result.ok) {
            applyFormErrors(form, result.errors || {});
            toastError(result.error || 'Could not apply stock adjustment.');
            return;
          }

          close();
          const { product: updated, adjustment } = result.data;
          const sign = adjustment.delta > 0 ? `+${adjustment.delta}` : `${adjustment.delta}`;
          toastSuccess(
            `${updated.name}: stock updated (${sign}) → ${updated.stock} units.`
          );
          onUpdated();
        } catch (error) {
          toastError(error.message || 'Failed to save stock adjustment.');
        }
      });
    },
  });
}

/**
 * Open the Configure Low-Stock Threshold modal.
 * @param {object} product
 * @param {() => void} onUpdated
 */
function openThresholdModal(product, onUpdated) {
  const bodyHtml = `
    <p class="text-secondary" style="margin-bottom: var(--space-4); font-size: var(--text-sm);">
      Configure when <strong>${escapeHtml(product.name)}</strong> (<span class="text-mono">${escapeHtml(product.sku)}</span>) triggers a Low-Stock alert.
      Current stock: <strong class="tabular-nums">${product.stock}</strong> units.
    </p>
    <form id="threshold-form" novalidate>
      <div class="form-group">
        <label class="form-label" for="threshold-input">Low-Stock Threshold <span class="required-mark">*</span></label>
        <input
          id="threshold-input"
          name="lowStockThreshold"
          type="number"
          step="1"
          min="0"
          inputmode="numeric"
          class="form-input tabular-nums"
          value="${escapeHtml(product.lowStockThreshold)}"
          required
        />
        <span class="form-hint" id="threshold-status-preview"></span>
        <span class="form-error" data-error-for="lowStockThreshold"></span>
      </div>
    </form>
  `;

  const footerHtml = `
    <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
    <button type="submit" form="threshold-form" class="btn btn-primary">Save Threshold</button>
  `;

  openModal({
    title: 'Configure Low-Stock Threshold',
    size: 'sm',
    bodyHtml,
    footerHtml,
    onMount: (modalEl, close) => {
      const form = modalEl.querySelector('#threshold-form');
      const input = modalEl.querySelector('#threshold-input');
      const preview = modalEl.querySelector('#threshold-status-preview');

      const updatePreview = () => {
        if (!input || !preview) return;
        const val = Number(input.value);
        if (!Number.isInteger(val) || val < 0) {
          preview.textContent = 'Enter a whole number of 0 or greater.';
          return;
        }
        const projectedStatus = getStockStatus({ stock: product.stock, lowStockThreshold: val });
        const label = projectedStatus === STOCK_STATUS.OUT_OF_STOCK
          ? 'Out of Stock'
          : projectedStatus === STOCK_STATUS.LOW_STOCK
            ? 'Low Stock'
            : 'In Stock';
        preview.textContent = `With threshold ${val}, current status will be: ${label}.`;
      };

      input?.addEventListener('input', updatePreview);
      updatePreview();

      form?.addEventListener('submit', (event) => {
        event.preventDefault();
        try {
          const result = updateThreshold(product.id, input?.value);
          if (!result.ok) {
            applyFormErrors(form, result.errors || {});
            toastError(result.error || 'Invalid threshold value.');
            return;
          }
          close();
          toastSuccess(
            `Updated threshold for ${result.data.name} to ${result.data.lowStockThreshold} units.`
          );
          onUpdated();
        } catch (error) {
          toastError(error.message || 'Failed to update threshold.');
        }
      });
    },
  });
}

/**
 * Render the 4 inventory summary KPI cards and sync filter tab badges.
 * @param {HTMLElement} summaryRegion
 * @param {HTMLElement} tabsEl
 */
function renderSummaryAndTabs(summaryRegion, tabsEl) {
  const summary = getInventorySummary();

  summaryRegion.innerHTML = `
    <button type="button" class="kpi-card" data-inv-tab="all">
      <div class="kpi-card-top">
        <span class="kpi-label">Total Stock Units</span>
        <span class="kpi-icon kpi-icon-primary">${icon('package', 18)}</span>
      </div>
      <div class="kpi-value">${summary.totalUnits.toLocaleString('en-US')}</div>
      <div class="kpi-meta tabular-nums">Across ${summary.totalProducts} active product${summary.totalProducts === 1 ? '' : 's'}</div>
    </button>

    <button type="button" class="kpi-card" data-inv-tab="${STOCK_STATUS.IN_STOCK}">
      <div class="kpi-card-top">
        <span class="kpi-label">In Stock</span>
        <span class="kpi-icon kpi-icon-success">${icon('checkCircle', 18)}</span>
      </div>
      <div class="kpi-value">${summary.inStockCount}</div>
      <div class="kpi-meta">Above configured alert thresholds</div>
    </button>

    <button type="button" class="kpi-card" data-inv-tab="${STOCK_STATUS.LOW_STOCK}">
      <div class="kpi-card-top">
        <span class="kpi-label">Low Stock</span>
        <span class="kpi-icon kpi-icon-warning">${icon('alertTriangle', 18)}</span>
      </div>
      <div class="kpi-value">${summary.lowStockCount}</div>
      <div class="kpi-meta">At or below threshold — restock soon</div>
    </button>

    <button type="button" class="kpi-card" data-inv-tab="${STOCK_STATUS.OUT_OF_STOCK}">
      <div class="kpi-card-top">
        <span class="kpi-label">Out of Stock</span>
        <span class="kpi-icon kpi-icon-danger">${icon('xCircle', 18)}</span>
      </div>
      <div class="kpi-value">${summary.outOfStockCount}</div>
      <div class="kpi-meta">0 units available for new orders</div>
    </button>
  `;

  const tabs = [
    { key: 'all', label: `All (${summary.totalProducts})` },
    { key: STOCK_STATUS.OUT_OF_STOCK, label: `Out of Stock (${summary.outOfStockCount})` },
    { key: STOCK_STATUS.LOW_STOCK, label: `Low Stock (${summary.lowStockCount})` },
    { key: STOCK_STATUS.IN_STOCK, label: `In Stock (${summary.inStockCount})` },
  ];

  tabsEl.innerHTML = tabs
    .map(
      (t) => `
        <button
          type="button"
          class="filter-tab ${viewState.status === t.key ? 'is-active' : ''}"
          data-inv-tab="${t.key}"
        >
          ${escapeHtml(t.label)}
        </button>
      `
    )
    .join('');
}

/**
 * Render the Current Inventory table region.
 * @param {HTMLElement} tableRegion
 */
function renderInventoryTable(tableRegion) {
  const rows = queryInventory({
    search: viewState.search,
    status: viewState.status,
    sortBy: viewState.sortBy,
  });

  if (rows.length === 0) {
    const isFiltered = Boolean(viewState.search.trim()) || viewState.status !== 'all';
    tableRegion.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">${icon(isFiltered ? 'search' : 'package', 22)}</div>
        <h3 class="empty-state-title">${isFiltered ? 'No matching inventory items' : 'No products in inventory'}</h3>
        <p class="empty-state-desc">
          ${isFiltered ? 'Try switching the stock status filter or clearing your search.' : 'Add products in the Products view to start managing inventory.'}
        </p>
        ${isFiltered ? '<button type="button" class="btn btn-secondary btn-sm" data-inv-reset-filters>Show All Items</button>' : ''}
      </div>
    `;
    return;
  }

  tableRegion.innerHTML = `
    <div class="table-wrapper">
      <table class="data-table data-table-responsive">
        <thead>
          <tr>
            <th>Product</th>
            <th>SKU</th>
            <th class="text-right">Current Stock</th>
            <th class="text-right">Low-Stock Threshold</th>
            <th>Status</th>
            <th class="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((item) => {
            const thresholdBase = Math.max(item.lowStockThreshold * 2, 10);
            const meterPct = item.stock <= 0 ? 0 : Math.min(100, Math.max(8, Math.round((item.stock / thresholdBase) * 100)));
            const meterClass = item.stockStatus === STOCK_STATUS.OUT_OF_STOCK
              ? 'is-out'
              : item.stockStatus === STOCK_STATUS.LOW_STOCK
                ? 'is-low'
                : 'is-healthy';

            return `
            <tr>
              <td data-label="Product">
                <div style="font-weight: 600;">${escapeHtml(item.name)}</div>
                <div class="text-muted" style="font-size: var(--text-xs);">${escapeHtml(item.category)}</div>
              </td>
              <td data-label="SKU"><span class="text-mono">${escapeHtml(item.sku)}</span></td>
              <td data-label="Current Stock" class="text-right tabular-nums" style="font-weight: 700; font-size: var(--text-base);">
                <div class="stock-meter">
                  <div class="stock-meter-track" aria-hidden="true">
                    <div class="stock-meter-fill ${meterClass}" style="width: ${meterPct}%;"></div>
                  </div>
                  <span>${item.stock}</span>
                </div>
              </td>
              <td data-label="Threshold" class="text-right tabular-nums text-secondary">
                ${item.lowStockThreshold}
              </td>
              <td data-label="Status">${renderStockStatusBadge(item.stockStatus)}</td>
              <td data-label="Actions" class="text-right">
                <div class="table-actions">
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    data-inv-threshold="${escapeHtml(item.id)}"
                  >
                    Threshold
                  </button>
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    data-inv-adjust="${escapeHtml(item.id)}"
                  >
                    ${icon('sliders', 14)}
                    <span>Adjust</span>
                  </button>
                </div>
              </td>
            </tr>
          `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

/**
 * Render the Stock Adjustment History table region.
 * @param {HTMLElement} historyRegion
 * @param {HTMLElement | null} historyCountEl
 */
function renderHistoryTable(historyRegion, historyCountEl) {
  const entries = getAdjustmentHistory({
    type: viewState.historyType,
    search: viewState.historySearch,
  });

  if (historyCountEl) {
    historyCountEl.textContent = `${entries.length} stock movement${entries.length === 1 ? '' : 's'} recorded`;
  }

  if (entries.length === 0) {
    historyRegion.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">${icon('clock', 22)}</div>
        <h3 class="empty-state-title">No stock adjustments match</h3>
        <p class="empty-state-desc">Manual adjustments, order deductions, and cancellation restorations appear here chronologically.</p>
      </div>
    `;
    return;
  }

  historyRegion.innerHTML = `
    <div class="table-wrapper">
      <table class="data-table data-table-responsive">
        <thead>
          <tr>
            <th>Time</th>
            <th>Product</th>
            <th>Type</th>
            <th class="text-right">Change</th>
            <th class="text-right">Stock Level</th>
            <th>Reason &amp; Notes</th>
          </tr>
        </thead>
        <tbody>
          ${entries.map((entry) => {
            const isPositive = entry.delta > 0;
            const deltaColor = isPositive ? 'var(--color-success)' : 'var(--color-danger)';
            const deltaText = isPositive ? `+${entry.delta}` : `${entry.delta}`;
            const orderLink = entry.referenceId
              ? `<button type="button" class="btn btn-ghost btn-sm text-mono" style="padding: 0 4px; height: auto; color: var(--color-primary);" data-inv-open-order="${escapeHtml(entry.referenceId)}">${escapeHtml(entry.referenceId)}</button>`
              : '';
            return `
              <tr>
                <td data-label="Time" class="text-muted" style="font-size: var(--text-xs); white-space: nowrap;" title="${escapeHtml(formatDateTime(entry.timestamp))}">
                  <div>${escapeHtml(formatRelativeTime(entry.timestamp))}</div>
                  <div style="opacity: 0.78;">${escapeHtml(formatDateTime(entry.timestamp))}</div>
                </td>
                <td data-label="Product">
                  <div style="font-weight: 500;">${escapeHtml(entry.productName)}</div>
                  <div class="text-muted text-mono">${escapeHtml(entry.productSku)}</div>
                </td>
                <td data-label="Type">${renderMovementBadge(entry.type)}</td>
                <td data-label="Change" class="text-right tabular-nums" style="font-weight: 700; color: ${deltaColor};">
                  ${escapeHtml(deltaText)}
                </td>
                <td data-label="Stock Level" class="text-right tabular-nums text-secondary" style="white-space: nowrap;">
                  ${entry.previousStock} → <strong>${entry.newStock}</strong>
                </td>
                <td data-label="Reason">
                  <div style="font-weight: 500; display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                    <span>${escapeHtml(entry.reason)}</span>
                    ${orderLink}
                  </div>
                  ${entry.note ? `<div class="text-muted" style="font-size: var(--text-xs); margin-top: 2px;">${escapeHtml(entry.note)}</div>` : ''}
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

/**
 * Render the Inventory Management view.
 * Supports deep-link query params:
 *  - ?status=low_stock | out_of_stock | in_stock
 *  - ?adjust=<productId> (opens stock adjustment modal immediately)
 *
 * @param {HTMLElement} container
 * @param {{ params: URLSearchParams, topbarActionsEl: HTMLElement | null, navigateTo: Function, updateSidebarAlerts: Function }} context
 */
export function renderInventoryView(container, { params, topbarActionsEl, navigateTo, updateSidebarAlerts }) {
  const paramStatus = params.get('status');
  if (
    paramStatus === 'all' ||
    paramStatus === STOCK_STATUS.IN_STOCK ||
    paramStatus === STOCK_STATUS.LOW_STOCK ||
    paramStatus === STOCK_STATUS.OUT_OF_STOCK
  ) {
    viewState.status = paramStatus;
  }

  if (topbarActionsEl) {
    topbarActionsEl.innerHTML = `
      <button type="button" class="btn btn-secondary btn-sm" id="inv-export-history-btn" title="Export stock adjustment history to CSV">
        ${icon('download', 15)}
        <span class="hide-xs">Export Ledger</span>
      </button>
      <button type="button" class="btn btn-secondary btn-sm" id="inv-goto-products-btn">
        ${icon('package', 15)}
        <span>Catalog</span>
      </button>
    `;
    topbarActionsEl.querySelector('#inv-export-history-btn')?.addEventListener('click', () => {
      try {
        const stamp = new Date().toISOString().slice(0, 10);
        downloadCsvFile(`stockflow-inventory-ledger-${stamp}.csv`, exportInventoryHistoryCsv());
        toastSuccess('Exported stock adjustment history to CSV.');
      } catch (error) {
        toastError(error.message || 'Failed to export inventory ledger.');
      }
    });
    topbarActionsEl.querySelector('#inv-goto-products-btn')?.addEventListener('click', () => {
      navigateTo('products');
    });
  }

  container.innerHTML = `
    <div class="view-stack">
      <!-- Inventory Summary KPI Strip -->
      <section id="inventory-summary-region" class="kpi-grid" aria-label="Inventory summary"></section>

      <!-- Smart Restock Recommendations (Bonus Feature) -->
      <section id="inventory-smart-alerts-region" aria-label="Smart restock recommendations"></section>

      <!-- Current Stock Table -->
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Stock Levels &amp; Thresholds</h2>
            <p class="card-subtitle">Increase or decrease stock and tune alert thresholds per product</p>
          </div>
          <div id="inventory-status-tabs" class="filter-tabs" role="tablist" aria-label="Filter by stock status"></div>
        </div>

        <div class="card-body" style="padding-bottom: var(--space-3);">
          <div class="toolbar" style="margin-bottom: 0;">
            <div class="toolbar-group">
              <div class="search-field">
                <span class="search-field-icon">${icon('search', 15)}</span>
                <input
                  id="inventory-search-input"
                  type="search"
                  class="form-input"
                  placeholder="Search product name, SKU, or category..."
                  value="${escapeHtml(viewState.search)}"
                  aria-label="Search inventory"
                />
              </div>

              <select id="inventory-sort-select" class="form-select" style="width: auto; min-width: 185px;" aria-label="Sort inventory">
                <option value="stock_asc" ${viewState.sortBy === 'stock_asc' ? 'selected' : ''}>Stock: Low → High</option>
                <option value="stock_desc" ${viewState.sortBy === 'stock_desc' ? 'selected' : ''}>Stock: High → Low</option>
                <option value="name_asc" ${viewState.sortBy === 'name_asc' ? 'selected' : ''}>Name: A → Z</option>
                <option value="threshold_desc" ${viewState.sortBy === 'threshold_desc' ? 'selected' : ''}>Threshold: High → Low</option>
              </select>
            </div>
          </div>
        </div>

        <div id="inventory-table-region" class="card-body card-body-flush" style="border-top: 1px solid var(--color-border);"></div>
      </section>

      <!-- Stock Adjustment History -->
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Stock Adjustment History</h2>
            <p class="card-subtitle" id="inventory-history-count">Loading movement ledger...</p>
          </div>
          <div style="display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap;">
            <input
              id="inventory-history-search"
              type="search"
              class="form-input"
              style="width: 210px;"
              placeholder="Search ledger..."
              value="${escapeHtml(viewState.historySearch)}"
              aria-label="Search stock adjustment history"
            />
            <select id="inventory-history-type" class="form-select" style="width: auto; min-width: 175px;" aria-label="Filter movement type">
              <option value="all" ${viewState.historyType === 'all' ? 'selected' : ''}>All Movements</option>
              <option value="increase" ${viewState.historyType === 'increase' ? 'selected' : ''}>Manual Increases</option>
              <option value="decrease" ${viewState.historyType === 'decrease' ? 'selected' : ''}>Manual Decreases</option>
              <option value="order_deduction" ${viewState.historyType === 'order_deduction' ? 'selected' : ''}>Order Deductions</option>
              <option value="order_restoration" ${viewState.historyType === 'order_restoration' ? 'selected' : ''}>Order Restorations</option>
            </select>
          </div>
        </div>

        <div id="inventory-history-region" class="card-body card-body-flush"></div>
      </section>
    </div>
  `;

  const viewRoot = container.querySelector('.view-stack');
  const summaryRegion = viewRoot.querySelector('#inventory-summary-region');
  const smartAlertsRegion = viewRoot.querySelector('#inventory-smart-alerts-region');
  const tabsEl = viewRoot.querySelector('#inventory-status-tabs');
  const searchInput = viewRoot.querySelector('#inventory-search-input');
  const sortSelect = viewRoot.querySelector('#inventory-sort-select');
  const tableRegion = viewRoot.querySelector('#inventory-table-region');
  const historyRegion = viewRoot.querySelector('#inventory-history-region');
  const historyCountEl = viewRoot.querySelector('#inventory-history-count');
  const historySearchInput = viewRoot.querySelector('#inventory-history-search');
  const historyTypeSelect = viewRoot.querySelector('#inventory-history-type');

  const renderSmartAlertsBanner = () => {
    if (!smartAlertsRegion) return;
    const alerts = getSmartLowStockAlerts({ limit: 4 });
    if (alerts.length === 0) {
      smartAlertsRegion.innerHTML = '';
      return;
    }

    smartAlertsRegion.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div style="display: flex; align-items: center; gap: var(--space-2);">
            <span class="kpi-icon kpi-icon-warning" style="width: 28px; height: 28px;">${icon('zap', 15)}</span>
            <div>
              <h2 class="card-title">Smart Restock Recommendations</h2>
              <p class="card-subtitle">Suggested reorder quantities based on threshold buffers and recent sales velocity</p>
            </div>
          </div>
          <span class="badge badge-warning">${alerts.length} action${alerts.length === 1 ? '' : 's'} suggested</span>
        </div>
        <div class="card-body card-body-flush">
          <ul class="alert-list">
            ${alerts.map((alert) => {
              const badgeClass = alert.severity === ALERT_SEVERITY.CRITICAL ? 'badge-danger' : 'badge-warning';
              const badgeLabel = alert.severity === ALERT_SEVERITY.CRITICAL ? 'Critical' : alert.severity === ALERT_SEVERITY.HIGH ? 'High Risk' : 'Low Stock';
              return `
                <li class="alert-item">
                  <div class="alert-item-main">
                    <div class="alert-item-name">${escapeHtml(alert.productName)} <span class="text-mono text-muted" style="font-weight: 400;">(${escapeHtml(alert.productSku)})</span></div>
                    <div class="text-muted" style="font-size: var(--text-xs); margin-top: 2px;">${escapeHtml(alert.insight)}</div>
                  </div>
                  <div class="alert-item-right">
                    <span class="badge ${badgeClass}">${badgeLabel}</span>
                    <button
                      type="button"
                      class="btn btn-primary btn-sm"
                      data-inv-adjust="${escapeHtml(alert.productId)}"
                      data-inv-qty="${alert.suggestedReorderQty}"
                    >
                      Restock +${alert.suggestedReorderQty}
                    </button>
                  </div>
                </li>
              `;
            }).join('')}
          </ul>
        </div>
      </div>
    `;
  };

  const refreshAllRegions = () => {
    renderSummaryAndTabs(summaryRegion, tabsEl);
    renderSmartAlertsBanner();
    renderInventoryTable(tableRegion);
    renderHistoryTable(historyRegion, historyCountEl);
    updateSidebarAlerts();
  };

  refreshAllRegions();

  searchInput?.addEventListener(
    'input',
    debounce(() => {
      viewState.search = searchInput.value;
      renderInventoryTable(tableRegion);
    }, 150)
  );

  sortSelect?.addEventListener('change', () => {
    viewState.sortBy = sortSelect.value;
    renderInventoryTable(tableRegion);
  });

  historySearchInput?.addEventListener(
    'input',
    debounce(() => {
      viewState.historySearch = historySearchInput.value;
      renderHistoryTable(historyRegion, historyCountEl);
    }, 150)
  );

  historyTypeSelect?.addEventListener('change', () => {
    viewState.historyType = historyTypeSelect.value;
    renderHistoryTable(historyRegion, historyCountEl);
  });

  // Scoped event delegation on .view-stack (zero listener leaks)
  viewRoot.addEventListener('click', (event) => {
    const tabBtn = event.target.closest('[data-inv-tab]');
    if (tabBtn) {
      viewState.status = tabBtn.dataset.invTab;
      renderSummaryAndTabs(summaryRegion, tabsEl);
      renderInventoryTable(tableRegion);
      return;
    }

    if (event.target.closest('[data-inv-reset-filters]')) {
      viewState.search = '';
      viewState.status = 'all';
      if (searchInput) searchInput.value = '';
      renderSummaryAndTabs(summaryRegion, tabsEl);
      renderInventoryTable(tableRegion);
      return;
    }

    const adjustBtn = event.target.closest('[data-inv-adjust]');
    if (adjustBtn) {
      const product = getProductById(adjustBtn.dataset.invAdjust);
      if (!product) {
        toastError('Product not found.');
        return;
      }
      const suggestedQty = Number(adjustBtn.dataset.invQty) || 1;
      openAdjustStockModal(product, refreshAllRegions, suggestedQty);
      return;
    }

    const thresholdBtn = event.target.closest('[data-inv-threshold]');
    if (thresholdBtn) {
      const product = getProductById(thresholdBtn.dataset.invThreshold);
      if (!product) {
        toastError('Product not found.');
        return;
      }
      openThresholdModal(product, refreshAllRegions);
      return;
    }

    const orderLink = event.target.closest('[data-inv-open-order]');
    if (orderLink) {
      navigateTo('orders', { orderId: orderLink.dataset.invOpenOrder });
    }
  });

  // Handle deep-link ?adjust=<productId>&qty=<suggested> (e.g., Smart Restock from Dashboard)
  const adjustProductId = params.get('adjust');
  const suggestedQtyParam = Number(params.get('qty')) || 1;
  if (adjustProductId || paramStatus) {
    window.history.replaceState(null, '', '#inventory');
  }
  if (adjustProductId) {
    const target = getProductById(adjustProductId);
    if (target) {
      openAdjustStockModal(target, refreshAllRegions, suggestedQtyParam);
    }
  }
}
