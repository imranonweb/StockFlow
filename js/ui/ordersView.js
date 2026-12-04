/**
 * Order Management View (20 Marks).
 *
 * Features:
 *  - Order status KPIs & filter tabs (All, Pending, Processing, Completed, Cancelled)
 *  - Debounced search (Order ID, customer, product) & sorting
 *  - Create Order modal with dynamic multi-item picker, live stock availability check,
 *    and atomic stock deduction via orderService.createOrder()
 *  - Order Details modal showing immutable snapshotted prices, state-machine status
 *    transitions (Completed cannot return to Pending), and confirmed idempotent cancellation
 */

import {
  ORDER_STATUSES,
  getAllOrders,
  getOrderById,
  getAllowedNextStatuses,
  queryOrders,
  createOrder,
  updateOrderStatus,
  cancelOrder,
} from '../services/orderService.js';
import { getAllProducts } from '../services/productService.js';
import { exportOrdersCsv } from '../services/csvService.js';
import { downloadCsvFile } from '../utils/csv.js';
import { escapeHtml, debounce } from '../utils/dom.js';
import { formatCurrency, formatDateTime, formatRelativeTime, roundCurrency } from '../utils/formatters.js';
import { icon } from './icons.js';
import { openModal, confirmAction } from './modal.js';
import { toastSuccess, toastError } from './toast.js';

const viewState = {
  search: '',
  status: 'all',
  sortBy: 'newest',
};

/**
 * Semantic badge class for order statuses.
 * @param {string} status
 */
function getOrderStatusBadge(status) {
  switch (status) {
    case ORDER_STATUSES.COMPLETED:
      return '<span class="badge badge-success">Completed</span>';
    case ORDER_STATUSES.PROCESSING:
      return '<span class="badge badge-info">Processing</span>';
    case ORDER_STATUSES.CANCELLED:
      return '<span class="badge badge-danger">Cancelled</span>';
    case ORDER_STATUSES.PENDING:
    default:
      return '<span class="badge badge-warning">Pending</span>';
  }
}

/**
 * Highlight form validation errors inside a modal form.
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
 * Confirm and execute an order cancellation (restoring stock exactly once).
 * @param {string} orderId
 * @param {() => void} onSuccess
 */
async function handleCancelOrderFlow(orderId, onSuccess) {
  const order = getOrderById(orderId);
  if (!order) {
    toastError('Order not found.');
    return false;
  }

  const totalUnits = (order.items || []).reduce((sum, it) => sum + Number(it.quantity || 0), 0);
  const confirmed = await confirmAction({
    title: `Cancel Order ${order.id}?`,
    message: `Cancelling this order for ${order.customerName} (${formatCurrency(order.total)}) will permanently mark it as Cancelled and restore ${totalUnits} unit${totalUnits === 1 ? '' : 's'} back to product inventory.`,
    confirmLabel: 'Cancel Order & Restore Stock',
    cancelLabel: 'Keep Order',
    variant: 'danger',
  });

  if (!confirmed) return false;

  try {
    const result = cancelOrder(order.id);
    if (!result.ok) {
      toastError(result.error || 'Could not cancel order.');
      return false;
    }
    toastSuccess(`Order ${order.id} cancelled and stock restored.`);
    onSuccess();
    return true;
  } catch (error) {
    toastError(error.message || 'Failed to cancel order.');
    return false;
  }
}

/**
 * Open the Create Order modal with multi-item picker and live total/stock check.
 * @param {() => void} onCreated
 */
function openCreateOrderModal(onCreated) {
  const products = getAllProducts().slice().sort((a, b) => a.name.localeCompare(b.name));

  if (products.length === 0) {
    toastError('Add at least one product before creating an order.');
    return;
  }

  const productMap = new Map(products.map((p) => [p.id, p]));
  const firstAvailable = products.find((p) => p.stock > 0) || products[0];

  const buildProductOptionsHtml = (selectedId) =>
    products
      .map((p) => {
        const stockTag = p.stock === 0 ? 'OUT OF STOCK (0)' : `${p.stock} in stock`;
        const label = `${p.name} (${p.sku}) — ${formatCurrency(p.price)} · ${stockTag}`;
        return `<option value="${escapeHtml(p.id)}" ${p.id === selectedId ? 'selected' : ''}>${escapeHtml(label)}</option>`;
      })
      .join('');

  const createRowHtml = (selectedId = firstAvailable.id, quantity = 1) => `
    <div class="line-item-row" data-line-row>
      <select class="form-select" data-line-product aria-label="Select product">
        ${buildProductOptionsHtml(selectedId)}
      </select>
      <input
        type="number"
        min="1"
        step="1"
        inputmode="numeric"
        class="form-input tabular-nums"
        data-line-qty
        value="${quantity}"
        aria-label="Quantity"
      />
      <div class="text-right tabular-nums line-item-subtotal" data-line-subtotal style="font-weight: 600; font-size: var(--text-sm);">
        $0.00
      </div>
      <button type="button" class="btn btn-ghost btn-icon" data-remove-line aria-label="Remove line item" title="Remove line item">
        ${icon('trash', 15)}
      </button>
    </div>
  `;

  const bodyHtml = `
    <p class="text-secondary" style="font-size: var(--text-sm); margin-bottom: var(--space-4);">
      Record a customer order below. Stock availability is checked across all items and deducted automatically upon creation.
    </p>
    <form id="create-order-form" novalidate>
      <div class="form-grid" style="margin-bottom: var(--space-4);">
        <div class="form-group">
          <label class="form-label" for="ord-customer-name">Customer Name <span class="required-mark">*</span></label>
          <input
            id="ord-customer-name"
            name="customerName"
            type="text"
            class="form-input"
            placeholder="e.g., Clara Bennett"
            required
          />
          <span class="form-error" data-error-for="customerName"></span>
        </div>

        <div class="form-group">
          <label class="form-label" for="ord-customer-email">Customer Email <span class="required-mark">*</span></label>
          <input
            id="ord-customer-email"
            name="customerEmail"
            type="email"
            class="form-input"
            placeholder="e.g., clara.bennett@example.com"
            required
          />
          <span class="form-error" data-error-for="customerEmail"></span>
        </div>
      </div>

      <div class="form-group" style="margin-bottom: var(--space-4);">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
          <label class="form-label">Order Items <span class="required-mark">*</span></label>
          <button type="button" class="btn btn-secondary btn-sm" id="ord-add-line-btn">
            ${icon('plus', 14)}
            <span>Add Item</span>
          </button>
        </div>

        <div id="ord-line-items" class="line-items-box">
          ${createRowHtml(firstAvailable.id, 1)}
        </div>
        <span class="form-error" data-error-for="items"></span>
      </div>

      <div class="order-total-bar" style="margin-bottom: var(--space-4);">
        <div>
          <div style="font-size: var(--text-xs); font-weight: 600; color: var(--color-primary); text-transform: uppercase; letter-spacing: 0.04em;">
            Order Total (Price Snapshot)
          </div>
          <div id="ord-total-units" class="text-secondary" style="font-size: var(--text-xs);">1 unit</div>
        </div>
        <div id="ord-grand-total" class="tabular-nums" style="font-size: var(--text-xl); font-weight: 700; color: var(--color-text-primary);">
          $0.00
        </div>
      </div>

      <div class="form-group">
        <label class="form-label" for="ord-notes">Order Notes (Optional)</label>
        <textarea
          id="ord-notes"
          name="notes"
          class="form-textarea"
          placeholder="Shipping instructions or internal fulfillment notes..."
        ></textarea>
        <span class="form-error" data-error-for="notes"></span>
      </div>
    </form>
  `;

  const footerHtml = `
    <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
    <button type="submit" form="create-order-form" class="btn btn-primary">Create Order</button>
  `;

  openModal({
    title: 'Create Customer Order',
    size: 'lg',
    bodyHtml,
    footerHtml,
    onMount: (modalEl, close) => {
      const form = modalEl.querySelector('#create-order-form');
      const linesContainer = modalEl.querySelector('#ord-line-items');
      const addLineBtn = modalEl.querySelector('#ord-add-line-btn');
      const totalUnitsEl = modalEl.querySelector('#ord-total-units');
      const grandTotalEl = modalEl.querySelector('#ord-grand-total');
      const itemsErrorEl = modalEl.querySelector('[data-error-for="items"]');

      const collectItems = () => {
        const rows = Array.from(linesContainer.querySelectorAll('[data-line-row]'));
        return rows.map((row) => ({
          row,
          productId: row.querySelector('[data-line-product]')?.value ?? '',
          quantity: Number(row.querySelector('[data-line-qty]')?.value ?? 0),
        }));
      };

      const recalculate = () => {
        const rows = collectItems();
        const combinedByProduct = new Map();
        let totalUnits = 0;
        let grandTotal = 0;

        for (const item of rows) {
          const product = productMap.get(item.productId);
          const qty = Number.isInteger(item.quantity) && item.quantity > 0 ? item.quantity : 0;
          const lineTotal = product ? roundCurrency(product.price * qty) : 0;

          const subEl = item.row.querySelector('[data-line-subtotal]');
          if (subEl) subEl.textContent = formatCurrency(lineTotal);

          totalUnits += qty;
          grandTotal = roundCurrency(grandTotal + lineTotal);

          if (item.productId && qty > 0) {
            combinedByProduct.set(item.productId, (combinedByProduct.get(item.productId) || 0) + qty);
          }

          const removeBtn = item.row.querySelector('[data-remove-line]');
          if (removeBtn) removeBtn.disabled = rows.length <= 1;
        }

        if (totalUnitsEl) {
          totalUnitsEl.textContent = `${totalUnits} unit${totalUnits === 1 ? '' : 's'} · stock deducted automatically`;
        }
        if (grandTotalEl) {
          grandTotalEl.textContent = formatCurrency(grandTotal);
        }

        // Live stock sufficiency preview
        const warnings = [];
        for (const [productId, requested] of combinedByProduct.entries()) {
          const product = productMap.get(productId);
          if (product && requested > product.stock) {
            warnings.push(
              `Insufficient stock for "${product.name}" (requested ${requested}, available ${product.stock}).`
            );
          }
        }
        if (itemsErrorEl) {
          itemsErrorEl.textContent = warnings.join(' ');
        }
      };

      addLineBtn?.addEventListener('click', () => {
        const temp = document.createElement('div');
        temp.innerHTML = createRowHtml(firstAvailable.id, 1).trim();
        linesContainer.appendChild(temp.firstElementChild);
        recalculate();
      });

      linesContainer.addEventListener('click', (event) => {
        const removeBtn = event.target.closest('[data-remove-line]');
        if (!removeBtn) return;
        const rows = linesContainer.querySelectorAll('[data-line-row]');
        if (rows.length <= 1) return;
        removeBtn.closest('[data-line-row]')?.remove();
        recalculate();
      });

      linesContainer.addEventListener('change', recalculate);
      linesContainer.addEventListener('input', recalculate);
      recalculate();

      form?.addEventListener('submit', (event) => {
        event.preventDefault();
        const formData = new FormData(form);
        const items = collectItems().map(({ productId, quantity }) => ({ productId, quantity }));

        try {
          const result = createOrder({
            customerName: formData.get('customerName'),
            customerEmail: formData.get('customerEmail'),
            notes: formData.get('notes'),
            items,
          });

          if (!result.ok) {
            applyFormErrors(form, result.errors || {});
            toastError(result.error || 'Could not create order.');
            return;
          }

          close();
          toastSuccess(
            `Created order ${result.data.id} (${formatCurrency(result.data.total)}) and deducted stock.`
          );
          onCreated();
        } catch (error) {
          toastError(error.message || 'Failed to create order.');
        }
      });
    },
  });
}

/**
 * Open the Order Details & Status Management modal.
 * @param {string} orderId
 * @param {() => void} onUpdated
 */
function openOrderDetailsModal(orderId, onUpdated) {
  const order = getOrderById(orderId);
  if (!order) {
    toastError(`Order ${orderId} was not found.`);
    return;
  }

  const allowedNext = getAllowedNextStatuses(order.status);
  const canProcess = allowedNext.includes(ORDER_STATUSES.PROCESSING);
  const canComplete = allowedNext.includes(ORDER_STATUSES.COMPLETED);
  const canCancel = allowedNext.includes(ORDER_STATUSES.CANCELLED);

  let statusControlHtml = '';
  if (order.status === ORDER_STATUSES.COMPLETED) {
    statusControlHtml = `
      <div style="display: flex; align-items: center; gap: var(--space-2); padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--color-success-soft); border: 1px solid var(--color-success-border); color: var(--color-success); font-size: var(--text-sm);">
        ${icon('checkCircle', 17)}
        <span>This order is <strong>Completed</strong>. Completed orders are finalized and cannot move back to Pending or be cancelled.</span>
      </div>
    `;
  } else if (order.status === ORDER_STATUSES.CANCELLED) {
    statusControlHtml = `
      <div style="display: flex; align-items: center; gap: var(--space-2); padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--color-danger-soft); border: 1px solid var(--color-danger-border); color: var(--color-danger); font-size: var(--text-sm);">
        ${icon('ban', 17)}
        <span>This order is <strong>Cancelled</strong>. Its inventory stock has already been restored once and cannot be restored again.</span>
      </div>
    `;
  } else {
    statusControlHtml = `
      <div style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap; padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--color-bg-subtle); border: 1px solid var(--color-border);">
        <div style="font-size: var(--text-sm); font-weight: 500; color: var(--color-text-secondary);">
          Update Order Status
        </div>
        <div style="display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap;">
          ${canProcess ? `<button type="button" class="btn btn-secondary btn-sm" data-detail-status="${ORDER_STATUSES.PROCESSING}">Mark Processing</button>` : ''}
          ${canComplete ? `<button type="button" class="btn btn-primary btn-sm" data-detail-status="${ORDER_STATUSES.COMPLETED}">Mark Completed</button>` : ''}
          ${canCancel ? `<button type="button" class="btn btn-danger-soft btn-sm" data-detail-cancel>Cancel Order</button>` : ''}
        </div>
      </div>
    `;
  }

  const bodyHtml = `
    <div style="display: flex; flex-direction: column; gap: var(--space-4);">
      <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap;">
        <div>
          <div style="display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap;">
            <span class="text-mono" style="font-size: var(--text-base); font-weight: 700;">${escapeHtml(order.id)}</span>
            ${getOrderStatusBadge(order.status)}
          </div>
          <div class="text-muted" style="font-size: var(--text-xs); margin-top: 4px;">
            Placed ${escapeHtml(formatDateTime(order.createdAt))} · Last updated ${escapeHtml(formatRelativeTime(order.updatedAt))}
          </div>
        </div>
        <div class="text-right">
          <div class="text-muted" style="font-size: var(--text-xs);">Order Total</div>
          <div class="tabular-nums" style="font-size: var(--text-xl); font-weight: 700;">${formatCurrency(order.total)}</div>
        </div>
      </div>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: var(--space-3); padding: var(--space-3) var(--space-4); border: 1px solid var(--color-border); border-radius: var(--radius-md);">
        <div>
          <div class="text-muted" style="font-size: var(--text-xs);">Customer</div>
          <div style="font-weight: 600;">${escapeHtml(order.customerName)}</div>
          <div class="text-secondary" style="font-size: var(--text-xs);">${escapeHtml(order.customerEmail)}</div>
        </div>
        <div>
          <div class="text-muted" style="font-size: var(--text-xs);">Notes</div>
          <div class="text-secondary" style="font-size: var(--text-sm);">${order.notes ? escapeHtml(order.notes) : '<span class="text-muted">No notes provided</span>'}</div>
        </div>
      </div>

      <div>
        <div class="form-label" style="margin-bottom: var(--space-2);">Line Items (Snapshotted Prices at Order Time)</div>
        <div class="table-wrapper" style="border: 1px solid var(--color-border); border-radius: var(--radius-md);">
          <table class="data-table">
            <thead>
              <tr>
                <th>Product</th>
                <th class="text-right">Unit Price</th>
                <th class="text-right">Qty</th>
                <th class="text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              ${(order.items || []).map((item) => `
                <tr>
                  <td>
                    <div style="font-weight: 500;">${escapeHtml(item.productName)}</div>
                    <div class="text-muted text-mono">${escapeHtml(item.productSku)}</div>
                  </td>
                  <td class="text-right tabular-nums">${formatCurrency(item.unitPrice)}</td>
                  <td class="text-right tabular-nums">${item.quantity}</td>
                  <td class="text-right tabular-nums" style="font-weight: 600;">${formatCurrency(item.lineTotal)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      ${statusControlHtml}
    </div>
  `;

  openModal({
    title: `Order Details — ${order.id}`,
    size: 'lg',
    bodyHtml,
    footerHtml: '<button type="button" class="btn btn-secondary" data-modal-close>Close</button>',
    onMount: (modalEl) => {
      modalEl.addEventListener('click', async (event) => {
        const statusBtn = event.target.closest('[data-detail-status]');
        if (statusBtn) {
          const nextStatus = statusBtn.dataset.detailStatus;
          try {
            const res = updateOrderStatus(order.id, nextStatus);
            if (!res.ok) {
              toastError(res.error || 'Could not update status.');
              return;
            }
            toastSuccess(`Order ${order.id} marked as ${nextStatus}.`);
            onUpdated();
            openOrderDetailsModal(order.id, onUpdated);
          } catch (error) {
            toastError(error.message || 'Failed to update order status.');
          }
          return;
        }

        if (event.target.closest('[data-detail-cancel]')) {
          const cancelled = await handleCancelOrderFlow(order.id, onUpdated);
          if (cancelled) {
            openOrderDetailsModal(order.id, onUpdated);
          }
        }
      });
    },
  });
}

/**
 * Render the 4 order summary KPI cards and sync filter tabs.
 * @param {HTMLElement} summaryRegion
 * @param {HTMLElement} tabsEl
 */
function renderSummaryAndTabs(summaryRegion, tabsEl) {
  const orders = getAllOrders();
  const counts = {
    all: orders.length,
    [ORDER_STATUSES.PENDING]: 0,
    [ORDER_STATUSES.PROCESSING]: 0,
    [ORDER_STATUSES.COMPLETED]: 0,
    [ORDER_STATUSES.CANCELLED]: 0,
  };

  for (const order of orders) {
    if (counts[order.status] !== undefined) {
      counts[order.status] += 1;
    }
  }

  summaryRegion.innerHTML = `
    <button type="button" class="kpi-card" data-ord-tab="all">
      <div class="kpi-card-top">
        <span class="kpi-label">Total Orders</span>
        <span class="kpi-icon kpi-icon-primary">${icon('shoppingBag', 18)}</span>
      </div>
      <div class="kpi-value">${counts.all}</div>
      <div class="kpi-meta">${counts[ORDER_STATUSES.CANCELLED]} cancelled</div>
    </button>

    <button type="button" class="kpi-card" data-ord-tab="${ORDER_STATUSES.PENDING}">
      <div class="kpi-card-top">
        <span class="kpi-label">Pending</span>
        <span class="kpi-icon kpi-icon-warning">${icon('clock', 18)}</span>
      </div>
      <div class="kpi-value">${counts[ORDER_STATUSES.PENDING]}</div>
      <div class="kpi-meta">Awaiting fulfillment start</div>
    </button>

    <button type="button" class="kpi-card" data-ord-tab="${ORDER_STATUSES.PROCESSING}">
      <div class="kpi-card-top">
        <span class="kpi-label">Processing</span>
        <span class="kpi-icon kpi-icon-info">${icon('package', 18)}</span>
      </div>
      <div class="kpi-value">${counts[ORDER_STATUSES.PROCESSING]}</div>
      <div class="kpi-meta">Being packed or shipped</div>
    </button>

    <button type="button" class="kpi-card" data-ord-tab="${ORDER_STATUSES.COMPLETED}">
      <div class="kpi-card-top">
        <span class="kpi-label">Completed</span>
        <span class="kpi-icon kpi-icon-success">${icon('checkCircle', 18)}</span>
      </div>
      <div class="kpi-value">${counts[ORDER_STATUSES.COMPLETED]}</div>
      <div class="kpi-meta">Fulfilled &amp; finalized</div>
    </button>
  `;

  const tabs = [
    { key: 'all', label: `All (${counts.all})` },
    { key: ORDER_STATUSES.PENDING, label: `Pending (${counts[ORDER_STATUSES.PENDING]})` },
    { key: ORDER_STATUSES.PROCESSING, label: `Processing (${counts[ORDER_STATUSES.PROCESSING]})` },
    { key: ORDER_STATUSES.COMPLETED, label: `Completed (${counts[ORDER_STATUSES.COMPLETED]})` },
    { key: ORDER_STATUSES.CANCELLED, label: `Cancelled (${counts[ORDER_STATUSES.CANCELLED]})` },
  ];

  tabsEl.innerHTML = tabs
    .map(
      (t) => `
        <button
          type="button"
          class="filter-tab ${viewState.status === t.key ? 'is-active' : ''}"
          data-ord-tab="${escapeHtml(t.key)}"
        >
          ${escapeHtml(t.label)}
        </button>
      `
    )
    .join('');
}

/**
 * Render the Orders table region.
 * @param {HTMLElement} tableRegion
 */
function renderOrdersTable(tableRegion) {
  const allOrders = getAllOrders();
  const filtered = queryOrders(viewState);

  if (allOrders.length === 0) {
    tableRegion.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">${icon('shoppingBag', 22)}</div>
        <h3 class="empty-state-title">No orders yet</h3>
        <p class="empty-state-desc">Create your first customer order to automatically deduct inventory and track revenue.</p>
        <button type="button" class="btn btn-primary btn-sm" data-ord-create>
          ${icon('plus', 14)}
          <span>Create Order</span>
        </button>
      </div>
    `;
    return;
  }

  if (filtered.length === 0) {
    tableRegion.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">${icon('search', 22)}</div>
        <h3 class="empty-state-title">No matching orders</h3>
        <p class="empty-state-desc">Try clearing your search term or switching the order status filter.</p>
        <button type="button" class="btn btn-secondary btn-sm" data-ord-reset-filters>
          Show All Orders
        </button>
      </div>
    `;
    return;
  }

  tableRegion.innerHTML = `
    <div class="table-wrapper">
      <table class="data-table data-table-responsive">
        <thead>
          <tr>
            <th>Order ID</th>
            <th>Customer</th>
            <th>Items</th>
            <th class="text-right">Total</th>
            <th>Status</th>
            <th>Date</th>
            <th class="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.map((order) => {
            const items = order.items || [];
            const totalUnits = items.reduce((sum, it) => sum + Number(it.quantity || 0), 0);
            const firstItemName = items[0]?.productName ?? '—';
            const extraItems = items.length > 1 ? ` +${items.length - 1} more` : '';
            const allowedNext = getAllowedNextStatuses(order.status);
            const canCancel = allowedNext.includes(ORDER_STATUSES.CANCELLED);

            return `
              <tr>
                <td data-label="Order ID">
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm text-mono"
                    style="padding: 2px 6px; font-weight: 700; color: var(--color-primary);"
                    data-ord-view="${escapeHtml(order.id)}"
                  >
                    ${escapeHtml(order.id)}
                  </button>
                </td>
                <td data-label="Customer">
                  <div style="font-weight: 500;">${escapeHtml(order.customerName)}</div>
                  <div class="text-muted" style="font-size: var(--text-xs);">${escapeHtml(order.customerEmail)}</div>
                </td>
                <td data-label="Items">
                  <div style="font-size: var(--text-sm); max-width: 240px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    ${escapeHtml(firstItemName)}${escapeHtml(extraItems)}
                  </div>
                  <div class="text-muted tabular-nums" style="font-size: var(--text-xs);">
                    ${totalUnits} unit${totalUnits === 1 ? '' : 's'} across ${items.length} SKU${items.length === 1 ? '' : 's'}
                  </div>
                </td>
                <td data-label="Total" class="text-right tabular-nums" style="font-weight: 700;">${formatCurrency(order.total)}</td>
                <td data-label="Status">${getOrderStatusBadge(order.status)}</td>
                <td data-label="Date" class="text-muted" style="font-size: var(--text-xs); white-space: nowrap;" title="${escapeHtml(formatDateTime(order.createdAt))}">
                  ${escapeHtml(formatRelativeTime(order.createdAt))}
                </td>
                <td data-label="Actions" class="text-right">
                  <div class="table-actions">
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      data-ord-view="${escapeHtml(order.id)}"
                    >
                      ${icon('eye', 14)}
                      <span>Details</span>
                    </button>
                    ${canCancel ? `
                      <button
                        type="button"
                        class="btn btn-danger-soft btn-sm"
                        data-ord-cancel="${escapeHtml(order.id)}"
                        title="Cancel order and restore stock"
                      >
                        Cancel
                      </button>
                    ` : ''}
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
 * Render the Order Management view.
 * Supports deep-link query params:
 *  - ?action=new (opens Create Order modal immediately)
 *  - ?orderId=<ORD-XXXX> (opens Order Details modal immediately)
 *
 * @param {HTMLElement} container
 * @param {{ params: URLSearchParams, topbarActionsEl: HTMLElement | null, updateSidebarAlerts: Function }} context
 */
export function renderOrdersView(container, { params, topbarActionsEl, updateSidebarAlerts }) {
  container.innerHTML = `
    <div class="view-stack">
      <!-- Order Summary KPI Strip -->
      <section id="orders-summary-region" class="kpi-grid" aria-label="Order status summary"></section>

      <!-- Orders Table Card -->
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Customer Orders</h2>
            <p class="card-subtitle">Track fulfillment, inspect snapshotted items, and manage cancellations</p>
          </div>
          <div id="orders-status-tabs" class="filter-tabs" role="tablist" aria-label="Filter orders by status"></div>
        </div>

        <div class="card-body" style="padding-bottom: var(--space-3);">
          <div class="toolbar" style="margin-bottom: 0;">
            <div class="toolbar-group">
              <div class="search-field">
                <span class="search-field-icon">${icon('search', 15)}</span>
                <input
                  id="orders-search-input"
                  type="search"
                  class="form-input"
                  placeholder="Search order ID, customer, email, or product..."
                  value="${escapeHtml(viewState.search)}"
                  aria-label="Search orders"
                />
              </div>

              <select id="orders-sort-select" class="form-select" style="width: auto; min-width: 185px;" aria-label="Sort orders">
                <option value="newest" ${viewState.sortBy === 'newest' ? 'selected' : ''}>Sort: Newest First</option>
                <option value="oldest" ${viewState.sortBy === 'oldest' ? 'selected' : ''}>Sort: Oldest First</option>
                <option value="total_desc" ${viewState.sortBy === 'total_desc' ? 'selected' : ''}>Total: High → Low</option>
                <option value="total_asc" ${viewState.sortBy === 'total_asc' ? 'selected' : ''}>Total: Low → High</option>
              </select>
            </div>
          </div>
        </div>

        <div id="orders-table-region" class="card-body card-body-flush" style="border-top: 1px solid var(--color-border);"></div>
      </section>
    </div>
  `;

  const viewRoot = container.querySelector('.view-stack');
  const summaryRegion = viewRoot.querySelector('#orders-summary-region');
  const tabsEl = viewRoot.querySelector('#orders-status-tabs');
  const searchInput = viewRoot.querySelector('#orders-search-input');
  const sortSelect = viewRoot.querySelector('#orders-sort-select');
  const tableRegion = viewRoot.querySelector('#orders-table-region');

  const refreshAll = () => {
    renderSummaryAndTabs(summaryRegion, tabsEl);
    renderOrdersTable(tableRegion);
    updateSidebarAlerts();
  };

  if (topbarActionsEl) {
    topbarActionsEl.innerHTML = `
      <button type="button" class="btn btn-secondary btn-sm" id="ord-topbar-export-btn" title="Export orders report as CSV">
        ${icon('download', 15)}
        <span class="hide-xs">Export CSV</span>
      </button>
      <button type="button" class="btn btn-primary btn-sm" id="ord-topbar-create-btn">
        ${icon('plus', 15)}
        <span>Create Order</span>
      </button>
    `;
    topbarActionsEl.querySelector('#ord-topbar-export-btn')?.addEventListener('click', () => {
      try {
        const stamp = new Date().toISOString().slice(0, 10);
        downloadCsvFile(`stockflow-orders-${stamp}.csv`, exportOrdersCsv());
        toastSuccess('Exported orders report to CSV.');
      } catch (error) {
        toastError(error.message || 'Failed to export orders CSV.');
      }
    });
    topbarActionsEl.querySelector('#ord-topbar-create-btn')?.addEventListener('click', () => {
      openCreateOrderModal(refreshAll);
    });
  }

  refreshAll();

  searchInput?.addEventListener(
    'input',
    debounce(() => {
      viewState.search = searchInput.value;
      renderOrdersTable(tableRegion);
    }, 150)
  );

  sortSelect?.addEventListener('change', () => {
    viewState.sortBy = sortSelect.value;
    renderOrdersTable(tableRegion);
  });

  // Scoped event delegation on .view-stack (zero listener leaks)
  viewRoot.addEventListener('click', async (event) => {
    const tabBtn = event.target.closest('[data-ord-tab]');
    if (tabBtn) {
      viewState.status = tabBtn.dataset.ordTab;
      renderSummaryAndTabs(summaryRegion, tabsEl);
      renderOrdersTable(tableRegion);
      return;
    }

    if (event.target.closest('[data-ord-create]')) {
      openCreateOrderModal(refreshAll);
      return;
    }

    if (event.target.closest('[data-ord-reset-filters]')) {
      viewState.search = '';
      viewState.status = 'all';
      if (searchInput) searchInput.value = '';
      renderSummaryAndTabs(summaryRegion, tabsEl);
      renderOrdersTable(tableRegion);
      return;
    }

    const viewBtn = event.target.closest('[data-ord-view]');
    if (viewBtn) {
      openOrderDetailsModal(viewBtn.dataset.ordView, refreshAll);
      return;
    }

    const cancelBtn = event.target.closest('[data-ord-cancel]');
    if (cancelBtn) {
      await handleCancelOrderFlow(cancelBtn.dataset.ordCancel, refreshAll);
    }
  });

  // Handle deep-link params from Dashboard or Inventory History
  const targetOrderId = params.get('orderId');
  const actionParam = params.get('action');
  if (targetOrderId || actionParam) {
    window.history.replaceState(null, '', '#orders');
  }
  if (targetOrderId) {
    openOrderDetailsModal(targetOrderId, refreshAll);
  } else if (actionParam === 'new') {
    openCreateOrderModal(refreshAll);
  }
}
