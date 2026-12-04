/**
 * Dashboard View & Dynamic Analytics (15 Marks).
 *
 * Displays:
 *  - Dynamic KPIs: Total Products, Total Orders, Total Revenue, Stock Alerts
 *  - Recent Orders table with status badges and quick detail navigation
 *  - Low-Stock & Out-of-Stock Products panel with direct Restock action
 *  - Top-Selling Products leaderboard with units sold, revenue, and share bars
 */

import { getDashboardMetrics } from '../services/dashboardService.js';
import { getSmartLowStockAlerts, ALERT_SEVERITY } from '../services/alertService.js';
import { ORDER_STATUSES } from '../services/orderService.js';
import { escapeHtml } from '../utils/dom.js';
import { formatCurrency, formatDateTime, formatRelativeTime } from '../utils/formatters.js';
import { icon } from './icons.js';

/**
 * Map order status to semantic badge CSS class.
 * @param {string} status
 */
function getOrderBadgeClass(status) {
  switch (status) {
    case ORDER_STATUSES.COMPLETED:
      return 'badge-success';
    case ORDER_STATUSES.PROCESSING:
      return 'badge-info';
    case ORDER_STATUSES.CANCELLED:
      return 'badge-danger';
    case ORDER_STATUSES.PENDING:
    default:
      return 'badge-warning';
  }
}

/**
 * Render the Dashboard view into the main SPA outlet.
 * @param {HTMLElement} container
 * @param {{ topbarActionsEl: HTMLElement | null, navigateTo: Function }} context
 */
export function renderDashboardView(container, { topbarActionsEl, navigateTo }) {
  const metrics = getDashboardMetrics({
    recentLimit: 5,
    topSellingLimit: 5,
    lowStockLimit: 6,
  });

  if (topbarActionsEl) {
    topbarActionsEl.innerHTML = `
      <button type="button" class="btn btn-primary btn-sm" id="dash-quick-order-btn">
        ${icon('plus', 15)}
        <span>New Order</span>
      </button>
    `;
    topbarActionsEl.querySelector('#dash-quick-order-btn')?.addEventListener('click', () => {
      navigateTo('orders', { action: 'new' });
    });
  }

  const alertTone = metrics.outOfStockCount > 0
    ? 'danger'
    : metrics.lowStockCount > 0
      ? 'warning'
      : 'success';

  const recentOrdersHtml = metrics.recentOrders.length === 0
    ? `
      <div class="empty-state">
        <div class="empty-state-icon">${icon('shoppingBag', 22)}</div>
        <h3 class="empty-state-title">No orders recorded yet</h3>
        <p class="empty-state-desc">Create your first customer order to start tracking revenue and fulfillment.</p>
        <button type="button" class="btn btn-primary btn-sm" data-dash-nav="orders" data-dash-action="new">
          ${icon('plus', 14)}
          <span>Create Order</span>
        </button>
      </div>
    `
    : `
      <div class="table-wrapper">
        <table class="data-table data-table-responsive">
          <thead>
            <tr>
              <th>Order</th>
              <th>Customer</th>
              <th>Items</th>
              <th class="text-right">Total</th>
              <th>Status</th>
              <th class="text-right">Placed</th>
            </tr>
          </thead>
          <tbody>
            ${metrics.recentOrders.map((order) => {
              const unitCount = (order.items || []).reduce((sum, it) => sum + Number(it.quantity || 0), 0);
              return `
                <tr class="row-clickable" data-open-order="${escapeHtml(order.id)}" title="Click to inspect order ${escapeHtml(order.id)}">
                  <td data-label="Order"><span class="text-mono" style="font-weight: 600; color: var(--color-primary);">${escapeHtml(order.id)}</span></td>
                  <td data-label="Customer">
                    <div style="font-weight: 500;">${escapeHtml(order.customerName)}</div>
                    <div class="text-muted" style="font-size: var(--text-xs);">${escapeHtml(order.customerEmail)}</div>
                  </td>
                  <td data-label="Items" class="tabular-nums text-secondary">${unitCount} unit${unitCount === 1 ? '' : 's'}</td>
                  <td data-label="Total" class="text-right tabular-nums" style="font-weight: 600;">${formatCurrency(order.total)}</td>
                  <td data-label="Status"><span class="badge ${getOrderBadgeClass(order.status)}">${escapeHtml(order.status)}</span></td>
                  <td data-label="Placed" class="text-right text-muted" style="font-size: var(--text-xs);" title="${escapeHtml(formatDateTime(order.createdAt))}">
                    ${escapeHtml(formatRelativeTime(order.createdAt))}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

  const smartAlerts = getSmartLowStockAlerts({ limit: 6 });

  const lowStockHtml = smartAlerts.length === 0
    ? `
      <div class="empty-state">
        <div class="empty-state-icon" style="background: var(--color-success-soft); color: var(--color-success);">
          ${icon('checkCircle', 22)}
        </div>
        <h3 class="empty-state-title">All stock levels healthy</h3>
        <p class="empty-state-desc">No products are currently below their configured low-stock thresholds.</p>
      </div>
    `
    : `
      <ul class="alert-list">
        ${smartAlerts.map((alert) => {
          const badgeClass = alert.severity === ALERT_SEVERITY.CRITICAL
            ? 'badge-danger'
            : alert.severity === ALERT_SEVERITY.HIGH
              ? 'badge-warning'
              : 'badge-info';
          const badgeLabel = alert.severity === ALERT_SEVERITY.CRITICAL
            ? 'Critical · Out'
            : alert.severity === ALERT_SEVERITY.HIGH
              ? 'High Risk'
              : 'Low Stock';
          return `
            <li class="alert-item">
              <div class="alert-item-main">
                <div class="alert-item-name">${escapeHtml(alert.productName)}</div>
                <div class="alert-item-meta">
                  <span class="text-mono">${escapeHtml(alert.productSku)}</span>
                  <span>•</span>
                  <span class="tabular-nums"><strong>${alert.stock}</strong> / threshold ${alert.lowStockThreshold}</span>
                  ${alert.recentUnitsSold > 0 ? `<span>•</span><span>${alert.recentUnitsSold} sold</span>` : ''}
                </div>
                <div class="text-muted" style="font-size: var(--text-xs); margin-top: 3px;">
                  ${escapeHtml(alert.insight)}
                </div>
              </div>
              <div class="alert-item-right">
                <span class="badge ${badgeClass}">${badgeLabel}</span>
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  data-restock-product="${escapeHtml(alert.productId)}"
                  data-restock-qty="${alert.suggestedReorderQty}"
                  title="Pre-fill suggested restock of +${alert.suggestedReorderQty} units"
                >
                  Restock +${alert.suggestedReorderQty}
                </button>
              </div>
            </li>
          `;
        }).join('')}
      </ul>
    `;

  const maxUnits = metrics.topSellingProducts[0]?.unitsSold || 1;
  const topSellersHtml = metrics.topSellingProducts.length === 0
    ? `
      <div class="empty-state">
        <div class="empty-state-icon">${icon('trendingUp', 22)}</div>
        <h3 class="empty-state-title">No sales data yet</h3>
        <p class="empty-state-desc">Top-selling products appear here once non-cancelled orders are recorded.</p>
      </div>
    `
    : `
      <div class="top-sellers-list">
        ${metrics.topSellingProducts.map((item, idx) => {
          const pct = Math.max(8, Math.round((item.unitsSold / maxUnits) * 100));
          const stockLabel = item.inCatalog
            ? `${item.currentStock} in stock`
            : 'Removed from catalog';
          return `
            <div class="seller-row">
              <div class="seller-row-head">
                <div class="seller-identity">
                  <span class="seller-rank ${idx === 0 ? 'seller-rank-top' : ''}">${idx + 1}</span>
                  <div style="min-width: 0;">
                    <div class="seller-name">${escapeHtml(item.productName)}</div>
                    <div class="text-muted" style="font-size: var(--text-xs);">
                      <span class="text-mono">${escapeHtml(item.productSku)}</span> · ${escapeHtml(stockLabel)}
                    </div>
                  </div>
                </div>
                <div class="seller-stats">
                  <span class="seller-units">${item.unitsSold} sold</span>
                  <span class="seller-revenue">${formatCurrency(item.revenue)}</span>
                </div>
              </div>
              <div class="progress-track" aria-hidden="true">
                <div class="progress-fill" style="width: ${pct}%;"></div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

  container.innerHTML = `
    <div class="view-stack">
      <!-- Quick Actions Bar (Makes common admin workflows 1-click discoverable) -->
      <section class="quick-actions-bar" aria-label="Quick actions">
        <div class="quick-actions-copy">
          <h2 class="quick-actions-title">Quick Operations</h2>
          <p class="quick-actions-subtitle">Manage catalog items, update warehouse stock, or record a new customer order.</p>
        </div>
        <div class="quick-actions-buttons">
          <button type="button" class="btn btn-secondary btn-sm" data-dash-nav="products" data-dash-action="new">
            ${icon('plus', 14)}
            <span>Add Product</span>
          </button>
          <button type="button" class="btn btn-secondary btn-sm" data-dash-nav="inventory">
            ${icon('sliders', 14)}
            <span>Adjust Stock</span>
          </button>
          <button type="button" class="btn btn-primary btn-sm" data-dash-nav="orders" data-dash-action="new">
            ${icon('shoppingBag', 14)}
            <span>Create Order</span>
          </button>
        </div>
      </section>

      <!-- Dynamic KPI Cards -->
      <section class="kpi-grid" aria-label="Key performance metrics">
        <button type="button" class="kpi-card" data-dash-nav="products">
          <div class="kpi-card-top">
            <span class="kpi-label">Total Products</span>
            <span class="kpi-icon kpi-icon-primary">${icon('package', 18)}</span>
          </div>
          <div class="kpi-value">${metrics.totalProducts}</div>
          <div class="kpi-meta tabular-nums">${metrics.totalInventoryUnits.toLocaleString('en-US')} total units in stock</div>
        </button>

        <button type="button" class="kpi-card" data-dash-nav="orders">
          <div class="kpi-card-top">
            <span class="kpi-label">Total Orders</span>
            <span class="kpi-icon kpi-icon-info">${icon('shoppingBag', 18)}</span>
          </div>
          <div class="kpi-value">${metrics.totalOrders}</div>
          <div class="kpi-meta tabular-nums">
            ${metrics.pendingOrdersCount} pending · ${metrics.processingOrdersCount} processing · ${metrics.completedOrdersCount} completed
          </div>
        </button>

        <button type="button" class="kpi-card" data-dash-nav="orders">
          <div class="kpi-card-top">
            <span class="kpi-label">Total Revenue</span>
            <span class="kpi-icon kpi-icon-success">${icon('dollarSign', 18)}</span>
          </div>
          <div class="kpi-value">${formatCurrency(metrics.totalRevenue)}</div>
          <div class="kpi-meta tabular-nums">
            ${formatCurrency(metrics.completedRevenue)} completed · excl. ${metrics.cancelledOrdersCount} cancelled
          </div>
        </button>

        <button type="button" class="kpi-card" data-dash-nav="inventory" data-dash-status="${metrics.outOfStockCount > 0 ? 'out_of_stock' : 'low_stock'}">
          <div class="kpi-card-top">
            <span class="kpi-label">Stock Alerts</span>
            <span class="kpi-icon kpi-icon-${alertTone}">${icon('alertTriangle', 18)}</span>
          </div>
          <div class="kpi-value">${metrics.totalAlertCount}</div>
          <div class="kpi-meta tabular-nums">
            ${metrics.outOfStockCount} out of stock · ${metrics.lowStockCount} low stock
          </div>
        </button>
      </section>

      <!-- Recent Orders + Low-Stock Attention -->
      <section class="dashboard-grid">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Recent Orders</h2>
              <p class="card-subtitle">Latest customer orders across all statuses</p>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-dash-nav="orders">
              <span>View all</span>
              ${icon('arrowRight', 14)}
            </button>
          </div>
          <div class="card-body card-body-flush">
            ${recentOrdersHtml}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Smart Low-Stock Alerts</h2>
              <p class="card-subtitle">Prioritized by stockout risk and recent order demand</p>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-dash-nav="inventory">
              <span>Inventory</span>
              ${icon('arrowRight', 14)}
            </button>
          </div>
          <div class="card-body card-body-flush">
            ${lowStockHtml}
          </div>
        </div>
      </section>

      <!-- Top-Selling Products -->
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Top-Selling Products</h2>
            <p class="card-subtitle">Ranked by units sold across all non-cancelled orders</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-dash-nav="products">
            <span>Catalog</span>
            ${icon('arrowRight', 14)}
          </button>
        </div>
        <div class="card-body">
          ${topSellersHtml}
        </div>
      </section>
    </div>
  `;

  // Bind event delegation on the freshly mounted .view-stack root (not the
  // persistent #app-view container) so re-renders never accumulate stale listeners.
  const viewRoot = container.querySelector('.view-stack');
  viewRoot?.addEventListener('click', (event) => {
    const restockBtn = event.target.closest('[data-restock-product]');
    if (restockBtn) {
      const params = { adjust: restockBtn.dataset.restockProduct };
      if (restockBtn.dataset.restockQty) params.qty = restockBtn.dataset.restockQty;
      navigateTo('inventory', params);
      return;
    }

    const orderRow = event.target.closest('[data-open-order]');
    if (orderRow) {
      navigateTo('orders', { orderId: orderRow.dataset.openOrder });
      return;
    }

    const navTrigger = event.target.closest('[data-dash-nav]');
    if (navTrigger) {
      const target = navTrigger.dataset.dashNav;
      const params = {};
      if (navTrigger.dataset.dashStatus) params.status = navTrigger.dataset.dashStatus;
      if (navTrigger.dataset.dashAction) params.action = navTrigger.dataset.dashAction;
      navigateTo(target, params);
    }
  });
}
