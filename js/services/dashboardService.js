/**
 * Dashboard Analytics Service (Pure / Zero DOM).
 *
 * Calculates all dashboard KPIs, revenue, low-stock alerts, recent orders,
 * and top-selling products dynamically from persisted application data.
 */

import { roundCurrency } from '../utils/formatters.js';
import { getAllProducts } from './productService.js';
import { getAllOrders, ORDER_STATUSES } from './orderService.js';
import { getStockStatus, STOCK_STATUS } from './inventoryService.js';

/**
 * Compute all dynamic metrics for the Dashboard view.
 *
 * Revenue rule:
 *  - `totalRevenue` sums all non-cancelled orders (Pending + Processing + Completed).
 *  - `completedRevenue` sums only Completed orders (shown as supporting context).
 *  - `topSellingProducts` aggregates only non-cancelled orders using snapshotted
 *    lineTotals so historical sales stay accurate even if prices change or products
 *    are later deleted.
 *
 * @param {{ recentLimit?: number, topSellingLimit?: number, lowStockLimit?: number }} [options]
 */
export function getDashboardMetrics({
  recentLimit = 5,
  topSellingLimit = 5,
  lowStockLimit = 6,
} = {}) {
  const products = getAllProducts();
  const orders = getAllOrders();
  const productById = new Map(products.map((p) => [p.id, p]));

  // Inventory stock classification
  const lowStockProducts = [];
  const outOfStockProducts = [];
  let totalInventoryUnits = 0;

  for (const product of products) {
    totalInventoryUnits += Number(product.stock || 0);
    const status = getStockStatus(product);
    if (status === STOCK_STATUS.OUT_OF_STOCK) {
      outOfStockProducts.push({ ...product, stockStatus: status });
    } else if (status === STOCK_STATUS.LOW_STOCK) {
      lowStockProducts.push({ ...product, stockStatus: status });
    }
  }

  outOfStockProducts.sort((a, b) => a.name.localeCompare(b.name));
  lowStockProducts.sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name));

  const attentionProducts = [...outOfStockProducts, ...lowStockProducts].slice(0, lowStockLimit);

  // Order KPIs, revenue, and top-selling product aggregation
  let totalRevenue = 0;
  let completedRevenue = 0;
  let pendingOrdersCount = 0;
  let processingOrdersCount = 0;
  let completedOrdersCount = 0;
  let cancelledOrdersCount = 0;

  const salesByProduct = new Map();

  for (const order of orders) {
    if (order.status === ORDER_STATUSES.PENDING) pendingOrdersCount += 1;
    else if (order.status === ORDER_STATUSES.PROCESSING) processingOrdersCount += 1;
    else if (order.status === ORDER_STATUSES.COMPLETED) completedOrdersCount += 1;
    else if (order.status === ORDER_STATUSES.CANCELLED) cancelledOrdersCount += 1;

    if (order.status === ORDER_STATUSES.CANCELLED) {
      continue;
    }

    totalRevenue = roundCurrency(totalRevenue + Number(order.total || 0));
    if (order.status === ORDER_STATUSES.COMPLETED) {
      completedRevenue = roundCurrency(completedRevenue + Number(order.total || 0));
    }

    for (const item of order.items || []) {
      const existing = salesByProduct.get(item.productId) || {
        productId: item.productId,
        productName: item.productName,
        productSku: item.productSku,
        unitsSold: 0,
        revenue: 0,
        orderCount: 0,
      };

      const catalogProduct = productById.get(item.productId);
      existing.unitsSold += Number(item.quantity || 0);
      existing.revenue = roundCurrency(existing.revenue + Number(item.lineTotal || 0));
      existing.orderCount += 1;
      // Display latest catalog name if product still exists, otherwise preserve snapshot
      if (catalogProduct) {
        existing.productName = catalogProduct.name;
        existing.productSku = catalogProduct.sku;
        existing.currentStock = catalogProduct.stock;
        existing.inCatalog = true;
      } else {
        existing.currentStock = null;
        existing.inCatalog = false;
      }

      salesByProduct.set(item.productId, existing);
    }
  }

  const recentOrders = orders
    .slice()
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, recentLimit);

  const topSellingProducts = Array.from(salesByProduct.values())
    .sort((a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue)
    .slice(0, topSellingLimit);

  return {
    totalProducts: products.length,
    totalInventoryUnits,
    totalOrders: orders.length,
    pendingOrdersCount,
    processingOrdersCount,
    completedOrdersCount,
    cancelledOrdersCount,
    totalRevenue,
    completedRevenue,
    lowStockCount: lowStockProducts.length,
    outOfStockCount: outOfStockProducts.length,
    totalAlertCount: lowStockProducts.length + outOfStockProducts.length,
    lowStockProducts,
    outOfStockProducts,
    attentionProducts,
    recentOrders,
    topSellingProducts,
  };
}
