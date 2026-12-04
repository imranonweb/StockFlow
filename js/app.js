/**
 * StockFlow SPA Entry Point — Hash Router, Theme Controller & Global Shell Wiring.
 */

import { seedIfEmpty, resetDemoData } from './data/seed.js';
import { getInventorySummary } from './services/inventoryService.js';
import { getTheme, toggleTheme, THEMES } from './services/themeService.js';
import { escapeHtml, qs, qsa } from './utils/dom.js';
import { confirmAction } from './ui/modal.js';
import { toastSuccess, toastError, toastInfo } from './ui/toast.js';
import { icon } from './ui/icons.js';
import { renderDashboardView } from './ui/dashboardView.js';
import { renderProductsView } from './ui/productsView.js';
import { renderInventoryView } from './ui/inventoryView.js';
import { renderOrdersView } from './ui/ordersView.js';

/**
 * Placeholder factory for views scheduled in upcoming milestones (M5–M9).
 */
function createPendingView(title, milestoneLabel) {
  return (container) => {
    container.innerHTML = `
      <div class="card">
        <div class="card-body">
          <div class="empty-state">
            <div class="empty-state-icon">${icon('package', 22)}</div>
            <h2 class="empty-state-title">${escapeHtml(title)} View Ready</h2>
            <p class="empty-state-desc">
              The pure business-logic service is tested and active. This UI view will be mounted in ${escapeHtml(milestoneLabel)}.
            </p>
          </div>
        </div>
      </div>
    `;
  };
}

const ROUTES = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Real-time overview of inventory, orders, and revenue',
    render: renderDashboardView,
  },
  products: {
    title: 'Products',
    subtitle: 'Manage your catalog, pricing, SKUs, and categories',
    render: renderProductsView,
  },
  inventory: {
    title: 'Inventory',
    subtitle: 'Monitor stock levels, thresholds, and adjustment history',
    render: renderInventoryView,
  },
  orders: {
    title: 'Orders',
    subtitle: 'Create customer orders, track fulfillment, and manage cancellations',
    render: renderOrdersView,
  },
  activity: {
    title: 'Activity Log',
    subtitle: 'Chronological audit trail of product, inventory, and order events',
    render: createPendingView('Activity Log', 'Milestone 9'),
  },
};

const DEFAULT_ROUTE = 'dashboard';

/**
 * Parse window.location.hash into { route, params }.
 * Example: "#inventory?status=low_stock" -> { route: "inventory", params: URLSearchParams }
 */
function parseHash() {
  const rawHash = window.location.hash.replace(/^#/, '');
  const [routePart, queryPart = ''] = rawHash.split('?');
  const route = ROUTES[routePart] ? routePart : DEFAULT_ROUTE;
  const params = new URLSearchParams(queryPart);
  return { route, params };
}

/**
 * Programmatically navigate to a view with optional query params.
 * @param {string} route
 * @param {Record<string, string>} [params]
 */
export function navigateTo(route, params = {}) {
  const targetRoute = ROUTES[route] ? route : DEFAULT_ROUTE;
  const search = new URLSearchParams(params).toString();
  const nextHash = search ? `#${targetRoute}?${search}` : `#${targetRoute}`;

  if (window.location.hash === nextHash) {
    renderCurrentRoute();
  } else {
    window.location.hash = nextHash;
  }
}

/**
 * Render a brief loading skeleton state inside the main outlet.
 * @param {HTMLElement} container
 */
export function renderLoadingSkeleton(container) {
  container.innerHTML = `
    <div style="display: grid; gap: 1rem;">
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 1rem;">
        <div class="card"><div class="card-body"><span class="skeleton" style="height: 76px;"></span></div></div>
        <div class="card"><div class="card-body"><span class="skeleton" style="height: 76px;"></span></div></div>
        <div class="card"><div class="card-body"><span class="skeleton" style="height: 76px;"></span></div></div>
        <div class="card"><div class="card-body"><span class="skeleton" style="height: 76px;"></span></div></div>
      </div>
      <div class="card"><div class="card-body"><span class="skeleton" style="height: 220px;"></span></div></div>
    </div>
  `;
}

/**
 * Apply the active theme to <html> and synchronize the theme button's accessible label.
 * @param {'light' | 'dark'} theme
 */
function applyThemeToDom(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const btn = qs('#theme-toggle-btn');
  if (btn) {
    const nextLabel = theme === THEMES.DARK ? 'Switch to light mode' : 'Switch to dark mode';
    btn.setAttribute('aria-label', nextLabel);
    btn.setAttribute('title', nextLabel);
  }
}

/**
 * Refresh the sidebar low-stock / out-of-stock alert counter badge.
 */
export function updateSidebarAlerts() {
  const badge = qs('#nav-low-stock-badge');
  if (!badge) return;

  try {
    const summary = getInventorySummary();
    if (summary.alertCount > 0) {
      badge.textContent = String(summary.alertCount);
      badge.classList.remove('is-hidden');
      badge.setAttribute(
        'title',
        `${summary.outOfStockCount} out of stock, ${summary.lowStockCount} low stock`
      );
    } else {
      badge.classList.add('is-hidden');
    }
  } catch (error) {
    console.error('[StockFlow] Failed to update sidebar badge:', error);
  }
}

/**
 * Close the mobile sidebar drawer.
 */
function closeMobileSidebar() {
  const sidebar = qs('#sidebar');
  const backdrop = qs('#sidebar-backdrop');
  const openBtn = qs('#sidebar-open-btn');
  sidebar?.classList.remove('is-open');
  backdrop?.classList.remove('is-open');
  openBtn?.setAttribute('aria-expanded', 'false');
}

/**
 * Open the mobile sidebar drawer.
 */
function openMobileSidebar() {
  const sidebar = qs('#sidebar');
  const backdrop = qs('#sidebar-backdrop');
  const openBtn = qs('#sidebar-open-btn');
  sidebar?.classList.add('is-open');
  backdrop?.classList.add('is-open');
  openBtn?.setAttribute('aria-expanded', 'true');
}

/**
 * Render the active route into #app-view.
 */
export function renderCurrentRoute() {
  const { route, params } = parseHash();
  const routeConfig = ROUTES[route];

  // Update active navigation state
  for (const link of qsa('.nav-link')) {
    const isActive = link.dataset.route === route;
    link.classList.toggle('is-active', isActive);
    if (isActive) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  }

  // Update header metadata
  const titleEl = qs('#page-title');
  const subtitleEl = qs('#page-subtitle');
  const topbarActionsEl = qs('#topbar-actions');
  const viewContainer = qs('#app-view');

  if (titleEl) titleEl.textContent = routeConfig.title;
  if (subtitleEl) subtitleEl.textContent = routeConfig.subtitle;
  if (topbarActionsEl) topbarActionsEl.innerHTML = '';

  updateSidebarAlerts();
  closeMobileSidebar();

  if (!viewContainer) return;

  try {
    routeConfig.render(viewContainer, {
      route,
      params,
      topbarActionsEl,
      navigateTo,
      refreshApp: renderCurrentRoute,
      updateSidebarAlerts,
    });
  } catch (error) {
    console.error(`[StockFlow] Error rendering route "${route}":`, error);
    toastError('Something went wrong while rendering this view.');
    viewContainer.innerHTML = `
      <div class="card">
        <div class="card-body">
          <div class="empty-state">
            <h2 class="empty-state-title">Unable to load view</h2>
            <p class="empty-state-desc">${escapeHtml(error.message || 'Unexpected error occurred.')}</p>
          </div>
        </div>
      </div>
    `;
  }
}

/**
 * Wire global shell interactions (theme toggle, mobile drawer, demo reset, hash routing).
 */
function wireGlobalEvents() {
  // Dark / Light mode toggle
  qs('#theme-toggle-btn')?.addEventListener('click', () => {
    try {
      const nextTheme = toggleTheme();
      applyThemeToDom(nextTheme);
      toastInfo(`Switched to ${nextTheme === THEMES.DARK ? 'dark' : 'light'} mode.`);
    } catch (error) {
      toastError(error.message || 'Could not save theme preference.');
    }
  });

  // Mobile sidebar open / close
  qs('#sidebar-open-btn')?.addEventListener('click', openMobileSidebar);
  qs('#sidebar-close-btn')?.addEventListener('click', closeMobileSidebar);
  qs('#sidebar-backdrop')?.addEventListener('click', closeMobileSidebar);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && qs('#sidebar')?.classList.contains('is-open')) {
      closeMobileSidebar();
    }
  });

  // Reset Demo Data with destructive confirmation dialog
  qs('#reset-demo-btn')?.addEventListener('click', async () => {
    const confirmed = await confirmAction({
      title: 'Reset Demo Data?',
      message:
        'This will replace all current products, orders, stock adjustments, and activity logs with the original sample dataset. Your dark/light theme preference will be kept.',
      confirmLabel: 'Reset Data',
      cancelLabel: 'Cancel',
      variant: 'danger',
    });

    if (!confirmed) return;

    try {
      resetDemoData();
      renderCurrentRoute();
      toastSuccess('Demo data has been restored.');
    } catch (error) {
      toastError(error.message || 'Failed to reset demo data.');
    }
  });

  // Hash-based SPA navigation
  window.addEventListener('hashchange', renderCurrentRoute);
}

/**
 * Application bootstrap sequence.
 */
function bootstrap() {
  const viewContainer = qs('#app-view');
  if (viewContainer) {
    renderLoadingSkeleton(viewContainer);
  }

  try {
    seedIfEmpty();
  } catch (error) {
    console.error('[StockFlow] Seed initialization failed:', error);
    toastError('Unable to initialize LocalStorage data.');
  }

  applyThemeToDom(getTheme());
  wireGlobalEvents();

  if (!window.location.hash) {
    window.location.hash = `#${DEFAULT_ROUTE}`;
  } else {
    renderCurrentRoute();
  }
}

document.addEventListener('DOMContentLoaded', bootstrap);
