/**
 * Activity Log View (10 Marks).
 *
 * Features:
 *  - Chronological audit trail of Product, Inventory, Order, and System actions
 *  - Category filter tabs with live counts + debounced search
 *  - Both relative time and exact timestamp on every entry
 *  - Quick drill-down links to related Orders
 */

import { ACTIVITY_CATEGORIES, getActivities } from '../services/activityService.js';
import { escapeHtml, debounce } from '../utils/dom.js';
import { formatDateTime, formatRelativeTime } from '../utils/formatters.js';
import { icon } from './icons.js';

const viewState = {
  category: 'all',
  search: '',
};

const CATEGORY_META = Object.freeze({
  [ACTIVITY_CATEGORIES.PRODUCT]: {
    label: 'Product',
    badgeClass: 'badge-primary',
    iconName: 'package',
    iconTone: 'kpi-icon-primary',
  },
  [ACTIVITY_CATEGORIES.INVENTORY]: {
    label: 'Inventory',
    badgeClass: 'badge-warning',
    iconName: 'sliders',
    iconTone: 'kpi-icon-warning',
  },
  [ACTIVITY_CATEGORIES.ORDER]: {
    label: 'Order',
    badgeClass: 'badge-info',
    iconName: 'shoppingBag',
    iconTone: 'kpi-icon-info',
  },
  [ACTIVITY_CATEGORIES.SYSTEM]: {
    label: 'System',
    badgeClass: 'badge-neutral',
    iconName: 'info',
    iconTone: 'kpi-icon-success',
  },
});

/**
 * Format snake_case action key into a readable pill label (e.g. "order_cancelled" -> "Order Cancelled").
 * @param {string} action
 */
function formatActionLabel(action) {
  return String(action || 'event')
    .split('_')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Render category filter tabs with live counts across all stored activity entries.
 * @param {HTMLElement} tabsEl
 */
function renderCategoryTabs(tabsEl) {
  const allEntries = getActivities();
  const counts = {
    all: allEntries.length,
    [ACTIVITY_CATEGORIES.PRODUCT]: 0,
    [ACTIVITY_CATEGORIES.INVENTORY]: 0,
    [ACTIVITY_CATEGORIES.ORDER]: 0,
    [ACTIVITY_CATEGORIES.SYSTEM]: 0,
  };

  for (const entry of allEntries) {
    if (counts[entry.category] !== undefined) {
      counts[entry.category] += 1;
    }
  }

  const tabs = [
    { key: 'all', label: `All (${counts.all})` },
    { key: ACTIVITY_CATEGORIES.ORDER, label: `Orders (${counts[ACTIVITY_CATEGORIES.ORDER]})` },
    { key: ACTIVITY_CATEGORIES.INVENTORY, label: `Inventory (${counts[ACTIVITY_CATEGORIES.INVENTORY]})` },
    { key: ACTIVITY_CATEGORIES.PRODUCT, label: `Products (${counts[ACTIVITY_CATEGORIES.PRODUCT]})` },
    { key: ACTIVITY_CATEGORIES.SYSTEM, label: `System (${counts[ACTIVITY_CATEGORIES.SYSTEM]})` },
  ];

  tabsEl.innerHTML = tabs
    .map(
      (t) => `
        <button
          type="button"
          class="filter-tab ${viewState.category === t.key ? 'is-active' : ''}"
          data-act-tab="${escapeHtml(t.key)}"
        >
          ${escapeHtml(t.label)}
        </button>
      `
    )
    .join('');
}

/**
 * Render the filtered activity timeline region only.
 * @param {HTMLElement} listRegion
 * @param {HTMLElement | null} countEl
 */
function renderActivityList(listRegion, countEl) {
  const allEntries = getActivities();
  const filtered = getActivities({
    category: viewState.category,
    search: viewState.search,
  });

  if (countEl) {
    countEl.textContent = `Showing ${filtered.length} of ${allEntries.length} recorded event${allEntries.length === 1 ? '' : 's'}`;
  }

  if (allEntries.length === 0) {
    listRegion.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">${icon('clock', 22)}</div>
        <h3 class="empty-state-title">No activity recorded yet</h3>
        <p class="empty-state-desc">Actions across products, inventory, and orders will automatically appear here with timestamps.</p>
      </div>
    `;
    return;
  }

  if (filtered.length === 0) {
    listRegion.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">${icon('search', 22)}</div>
        <h3 class="empty-state-title">No matching activity entries</h3>
        <p class="empty-state-desc">Try switching the category filter or clearing your search query.</p>
        <button type="button" class="btn btn-secondary btn-sm" data-act-reset-filters>
          Show All Activity
        </button>
      </div>
    `;
    return;
  }

  listRegion.innerHTML = `
    <ul class="activity-list">
      ${filtered.map((entry) => {
        const meta = CATEGORY_META[entry.category] || CATEGORY_META[ACTIVITY_CATEGORIES.SYSTEM];
        const isOrderRef = entry.category === ACTIVITY_CATEGORIES.ORDER && entry.entityId;
        const entityChip = entry.entityId
          ? isOrderRef
            ? `<button type="button" class="btn btn-ghost btn-sm text-mono" style="padding: 1px 6px; height: auto; color: var(--color-primary);" data-act-open-order="${escapeHtml(entry.entityId)}">${escapeHtml(entry.entityId)}</button>`
            : `<span class="text-mono text-muted">${escapeHtml(entry.entityId)}</span>`
          : '';

        return `
          <li class="activity-item">
            <div class="activity-item-left">
              <span class="kpi-icon ${meta.iconTone}" style="width: 32px; height: 32px; margin-top: 2px;">
                ${icon(meta.iconName, 16)}
              </span>
              <div style="min-width: 0; flex: 1;">
                <div style="display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-bottom: 4px;">
                  <span class="badge ${meta.badgeClass}">${escapeHtml(meta.label)}</span>
                  <span class="text-muted" style="font-size: var(--text-xs); font-weight: 500;">
                    ${escapeHtml(formatActionLabel(entry.action))}
                  </span>
                  ${entityChip}
                </div>
                <p class="activity-item-desc">${escapeHtml(entry.description)}</p>
              </div>
            </div>
            <div class="activity-item-time" title="${escapeHtml(formatDateTime(entry.timestamp))}">
              <div style="font-weight: 600; color: var(--color-text-secondary);">${escapeHtml(formatRelativeTime(entry.timestamp))}</div>
              <div>${escapeHtml(formatDateTime(entry.timestamp))}</div>
            </div>
          </li>
        `;
      }).join('')}
    </ul>
  `;
}

/**
 * Render the Activity Log view.
 * @param {HTMLElement} container
 * @param {{ navigateTo: Function }} context
 */
export function renderActivityView(container, { navigateTo }) {
  container.innerHTML = `
    <div class="view-stack">
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">System Activity Log</h2>
            <p class="card-subtitle" id="activity-count-label">Loading activity timeline...</p>
          </div>
          <div id="activity-category-tabs" class="filter-tabs" role="tablist" aria-label="Filter activity by category"></div>
        </div>

        <div class="card-body" style="padding-bottom: var(--space-3);">
          <div class="toolbar" style="margin-bottom: 0;">
            <div class="toolbar-group">
              <div class="search-field" style="max-width: 420px;">
                <span class="search-field-icon">${icon('search', 15)}</span>
                <input
                  id="activity-search-input"
                  type="search"
                  class="form-input"
                  placeholder="Search descriptions, SKUs, order IDs, or actions..."
                  value="${escapeHtml(viewState.search)}"
                  aria-label="Search activity log"
                />
              </div>
            </div>
          </div>
        </div>

        <div id="activity-list-region" class="card-body card-body-flush" style="border-top: 1px solid var(--color-border);"></div>
      </section>
    </div>
  `;

  const viewRoot = container.querySelector('.view-stack');
  const tabsEl = viewRoot.querySelector('#activity-category-tabs');
  const searchInput = viewRoot.querySelector('#activity-search-input');
  const countEl = viewRoot.querySelector('#activity-count-label');
  const listRegion = viewRoot.querySelector('#activity-list-region');

  renderCategoryTabs(tabsEl);
  renderActivityList(listRegion, countEl);

  searchInput?.addEventListener(
    'input',
    debounce(() => {
      viewState.search = searchInput.value;
      renderActivityList(listRegion, countEl);
    }, 150)
  );

  // Scoped event delegation on .view-stack (zero listener leaks)
  viewRoot.addEventListener('click', (event) => {
    const tabBtn = event.target.closest('[data-act-tab]');
    if (tabBtn) {
      viewState.category = tabBtn.dataset.actTab;
      renderCategoryTabs(tabsEl);
      renderActivityList(listRegion, countEl);
      return;
    }

    if (event.target.closest('[data-act-reset-filters]')) {
      viewState.category = 'all';
      viewState.search = '';
      if (searchInput) searchInput.value = '';
      renderCategoryTabs(tabsEl);
      renderActivityList(listRegion, countEl);
      return;
    }

    const orderBtn = event.target.closest('[data-act-open-order]');
    if (orderBtn) {
      navigateTo('orders', { orderId: orderBtn.dataset.actOpenOrder });
    }
  });
}
