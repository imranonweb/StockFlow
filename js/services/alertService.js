/**
 * Smart Low-Stock Alerts Service (Bonus Feature — Pure Business Logic / Zero DOM).
 *
 * Combines live inventory stock levels, configured thresholds, and historical
 * non-cancelled order demand to prioritize restock urgency and recommend
 * concrete reorder quantities.
 */

import { getAllProducts } from './productService.js';
import { getAllOrders, ORDER_STATUSES } from './orderService.js';
import { getStockStatus, STOCK_STATUS } from './inventoryService.js';

export const ALERT_SEVERITY = Object.freeze({
  CRITICAL: 'critical', // Out of stock (0 units)
  HIGH: 'high',         // Low stock with active sales velocity or <= 50% of threshold
  MEDIUM: 'medium',     // Low stock (at or below threshold)
});

const SEVERITY_WEIGHT = Object.freeze({
  [ALERT_SEVERITY.CRITICAL]: 3,
  [ALERT_SEVERITY.HIGH]: 2,
  [ALERT_SEVERITY.MEDIUM]: 1,
});

/**
 * Compute Smart Low-Stock Alerts sorted by severity, demand velocity, and lowest stock.
 * @param {{ limit?: number | null }} [options]
 */
export function getSmartLowStockAlerts({ limit = null } = {}) {
  const products = getAllProducts();
  const orders = getAllOrders();

  // Aggregate total units sold per product from all non-cancelled orders
  const demandMap = new Map();
  for (const order of orders) {
    if (order.status === ORDER_STATUSES.CANCELLED) continue;
    for (const item of order.items || []) {
      const prev = demandMap.get(item.productId) || { unitsSold: 0, orderCount: 0 };
      prev.unitsSold += Number(item.quantity || 0);
      prev.orderCount += 1;
      demandMap.set(item.productId, prev);
    }
  }

  const alerts = [];

  for (const product of products) {
    const stockStatus = getStockStatus(product);
    if (stockStatus === STOCK_STATUS.IN_STOCK) continue;

    const demand = demandMap.get(product.id) || { unitsSold: 0, orderCount: 0 };
    const threshold = Number(product.lowStockThreshold || 0);
    const stock = Number(product.stock || 0);

    let severity = ALERT_SEVERITY.MEDIUM;
    if (stock === 0) {
      severity = ALERT_SEVERITY.CRITICAL;
    } else if (demand.unitsSold >= stock || stock <= Math.max(1, Math.floor(threshold / 2))) {
      severity = ALERT_SEVERITY.HIGH;
    }

    // Target stock buffer = max(2x threshold, 2x recent demand, at least 10 units)
    const targetBuffer = Math.max(threshold * 2, demand.unitsSold * 2, 10);
    const suggestedReorderQty = Math.max(1, targetBuffer - stock);

    let insight = '';
    if (stock === 0) {
      insight = demand.unitsSold > 0
        ? `Out of stock with ${demand.unitsSold} unit${demand.unitsSold === 1 ? '' : 's'} recently ordered. Immediate restock advised.`
        : 'Out of stock and unavailable for customer orders.';
    } else if (demand.unitsSold >= stock) {
      insight = `Only ${stock} left while recent orders totaled ${demand.unitsSold} units. High stockout risk.`;
    } else {
      insight = `${stock} of ${threshold} threshold remaining. Restock soon to maintain buffer.`;
    }

    alerts.push({
      productId: product.id,
      productName: product.name,
      productSku: product.sku,
      category: product.category,
      stock,
      lowStockThreshold: threshold,
      stockStatus,
      severity,
      recentUnitsSold: demand.unitsSold,
      recentOrderCount: demand.orderCount,
      suggestedReorderQty,
      insight,
    });
  }

  alerts.sort((a, b) => (
    SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity] ||
    b.recentUnitsSold - a.recentUnitsSold ||
    a.stock - b.stock ||
    a.productName.localeCompare(b.productName)
  ));

  if (typeof limit === 'number' && limit > 0) {
    return alerts.slice(0, limit);
  }

  return alerts;
}
