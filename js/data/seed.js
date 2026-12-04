/**
 * Fictional Demo Dataset & Seeding Helpers for StockFlow.
 *
 * Uses strictly fictional workspace/electronics products and @example.com
 * customer data — zero real customer PII or credentials.
 */

import {
  STORAGE_KEYS,
  clearAppData,
  readValue,
  writeCollection,
  writeValue,
} from './storage.js';

/**
 * Helper to generate relative ISO timestamps in the past so the dashboard
 * always opens with realistic recent activity regardless of the current date.
 * @param {number} hoursAgo
 * @returns {string}
 */
function hoursAgoIso(hoursAgo) {
  return new Date(Date.now() - hoursAgo * 60 * 60 * 1000).toISOString();
}

/**
 * Build a fresh, self-consistent initial dataset:
 *  - 10 products across 5 categories (healthy, low-stock, and out-of-stock)
 *  - 6 orders spanning Completed, Processing, Pending, and Cancelled
 *  - Matching stock adjustment history
 *  - Matching chronological activity log
 */
export function buildSeedData() {
  const products = [
    {
      id: 'PRD-1001',
      name: 'AeroKey Mechanical Keyboard 75%',
      sku: 'AK-KB-075',
      category: 'Keyboards',
      price: 129.0,
      stock: 24,
      lowStockThreshold: 8,
      createdAt: hoursAgoIso(240),
      updatedAt: hoursAgoIso(18),
    },
    {
      id: 'PRD-1002',
      name: 'PulsePro Wireless ANC Headphones',
      sku: 'PP-AU-400',
      category: 'Audio',
      price: 189.5,
      stock: 5, // Low stock (<= 8)
      lowStockThreshold: 8,
      createdAt: hoursAgoIso(220),
      updatedAt: hoursAgoIso(10),
    },
    {
      id: 'PRD-1003',
      name: 'LumenBar Monitor Light Bar',
      sku: 'LB-LT-210',
      category: 'Lighting',
      price: 64.0,
      stock: 32,
      lowStockThreshold: 10,
      createdAt: hoursAgoIso(200),
      updatedAt: hoursAgoIso(36),
    },
    {
      id: 'PRD-1004',
      name: 'VoltDock 11-in-1 USB-C Hub',
      sku: 'VD-AC-110',
      category: 'Accessories',
      price: 79.99,
      stock: 4, // Low stock (<= 6)
      lowStockThreshold: 6,
      createdAt: hoursAgoIso(190),
      updatedAt: hoursAgoIso(8),
    },
    {
      id: 'PRD-1005',
      name: 'SwiftDrive 2TB NVMe Portable SSD',
      sku: 'SD-ST-2000',
      category: 'Storage',
      price: 159.0,
      stock: 0, // Out of stock
      lowStockThreshold: 5,
      createdAt: hoursAgoIso(185),
      updatedAt: hoursAgoIso(5),
    },
    {
      id: 'PRD-1006',
      name: 'ErgoGlide Vertical Wireless Mouse',
      sku: 'EG-AC-050',
      category: 'Accessories',
      price: 54.5,
      stock: 19,
      lowStockThreshold: 6,
      createdAt: hoursAgoIso(170),
      updatedAt: hoursAgoIso(28),
    },
    {
      id: 'PRD-1007',
      name: 'StudioMic USB-C Condenser Kit',
      sku: 'SM-AU-120',
      category: 'Audio',
      price: 112.0,
      stock: 3, // Low stock (<= 5)
      lowStockThreshold: 5,
      createdAt: hoursAgoIso(160),
      updatedAt: hoursAgoIso(14),
    },
    {
      id: 'PRD-1008',
      name: 'NordicMat Merino Desk Pad (Large)',
      sku: 'NM-AC-900',
      category: 'Accessories',
      price: 38.0,
      stock: 46,
      lowStockThreshold: 12,
      createdAt: hoursAgoIso(150),
      updatedAt: hoursAgoIso(48),
    },
    {
      id: 'PRD-1009',
      name: 'KeyCraft Low-Profile Tactile Switches (70pk)',
      sku: 'KC-KB-070',
      category: 'Keyboards',
      price: 42.0,
      stock: 28,
      lowStockThreshold: 10,
      createdAt: hoursAgoIso(135),
      updatedAt: hoursAgoIso(30),
    },
    {
      id: 'PRD-1010',
      name: 'HaloDesk Warm LED Task Lamp',
      sku: 'HD-LT-305',
      category: 'Lighting',
      price: 89.0,
      stock: 11,
      lowStockThreshold: 5,
      createdAt: hoursAgoIso(120),
      updatedAt: hoursAgoIso(24),
    },
  ];

  const orders = [
    {
      id: 'ORD-5006',
      customerName: 'Amina Rahman',
      customerEmail: 'amina.rahman@example.com',
      items: [
        {
          productId: 'PRD-1001',
          productName: 'AeroKey Mechanical Keyboard 75%',
          productSku: 'AK-KB-075',
          unitPrice: 129.0,
          quantity: 2,
          lineTotal: 258.0,
        },
        {
          productId: 'PRD-1004',
          productName: 'VoltDock 11-in-1 USB-C Hub',
          productSku: 'VD-AC-110',
          unitPrice: 79.99,
          quantity: 1,
          lineTotal: 79.99,
        },
      ],
      total: 337.99,
      status: 'Pending',
      stockRestored: false,
      notes: 'Leave package with building reception.',
      createdAt: hoursAgoIso(3),
      updatedAt: hoursAgoIso(3),
    },
    {
      id: 'ORD-5005',
      customerName: 'Liam Chen',
      customerEmail: 'liam.chen@example.com',
      items: [
        {
          productId: 'PRD-1002',
          productName: 'PulsePro Wireless ANC Headphones',
          productSku: 'PP-AU-400',
          unitPrice: 189.5,
          quantity: 2,
          lineTotal: 379.0,
        },
        {
          productId: 'PRD-1008',
          productName: 'NordicMat Merino Desk Pad (Large)',
          productSku: 'NM-AC-900',
          unitPrice: 38.0,
          quantity: 2,
          lineTotal: 76.0,
        },
      ],
      total: 455.0,
      status: 'Processing',
      stockRestored: false,
      notes: 'Express shipping requested.',
      createdAt: hoursAgoIso(9),
      updatedAt: hoursAgoIso(6),
    },
    {
      id: 'ORD-5004',
      customerName: 'Sofia Patel',
      customerEmail: 'sofia.patel@example.com',
      items: [
        {
          productId: 'PRD-1005',
          productName: 'SwiftDrive 2TB NVMe Portable SSD',
          productSku: 'SD-ST-2000',
          unitPrice: 159.0,
          quantity: 3,
          lineTotal: 477.0,
        },
        {
          productId: 'PRD-1007',
          productName: 'StudioMic USB-C Condenser Kit',
          productSku: 'SM-AU-120',
          unitPrice: 112.0,
          quantity: 1,
          lineTotal: 112.0,
        },
      ],
      total: 589.0,
      status: 'Completed',
      stockRestored: false,
      notes: 'Team studio equipment batch.',
      createdAt: hoursAgoIso(22),
      updatedAt: hoursAgoIso(12),
    },
    {
      id: 'ORD-5003',
      customerName: 'Noah Brooks',
      customerEmail: 'noah.brooks@example.com',
      items: [
        {
          productId: 'PRD-1001',
          productName: 'AeroKey Mechanical Keyboard 75%',
          productSku: 'AK-KB-075',
          unitPrice: 129.0,
          quantity: 3,
          lineTotal: 387.0,
        },
        {
          productId: 'PRD-1003',
          productName: 'LumenBar Monitor Light Bar',
          productSku: 'LB-LT-210',
          unitPrice: 64.0,
          quantity: 4,
          lineTotal: 256.0,
        },
      ],
      total: 643.0,
      status: 'Completed',
      stockRestored: false,
      notes: '',
      createdAt: hoursAgoIso(40),
      updatedAt: hoursAgoIso(26),
    },
    {
      id: 'ORD-5002',
      customerName: 'Maya Lin',
      customerEmail: 'maya.lin@example.com',
      items: [
        {
          productId: 'PRD-1006',
          productName: 'ErgoGlide Vertical Wireless Mouse',
          productSku: 'EG-AC-050',
          unitPrice: 54.5,
          quantity: 2,
          lineTotal: 109.0,
        },
        {
          productId: 'PRD-1010',
          productName: 'HaloDesk Warm LED Task Lamp',
          productSku: 'HD-LT-305',
          unitPrice: 89.0,
          quantity: 1,
          lineTotal: 89.0,
        },
      ],
      total: 198.0,
      status: 'Cancelled',
      stockRestored: true,
      notes: 'Customer requested cancellation prior to dispatch.',
      createdAt: hoursAgoIso(56),
      updatedAt: hoursAgoIso(48),
    },
    {
      id: 'ORD-5001',
      customerName: 'Devon Park',
      customerEmail: 'devon.park@example.com',
      items: [
        {
          productId: 'PRD-1002',
          productName: 'PulsePro Wireless ANC Headphones',
          productSku: 'PP-AU-400',
          unitPrice: 189.5,
          quantity: 3,
          lineTotal: 568.5,
        },
        {
          productId: 'PRD-1009',
          productName: 'KeyCraft Low-Profile Tactile Switches (70pk)',
          productSku: 'KC-KB-070',
          unitPrice: 42.0,
          quantity: 5,
          lineTotal: 210.0,
        },
      ],
      total: 778.5,
      status: 'Completed',
      stockRestored: false,
      notes: 'Office onboarding kit.',
      createdAt: hoursAgoIso(74),
      updatedAt: hoursAgoIso(60),
    },
  ];

  const adjustments = [
    {
      id: 'ADJ-3005',
      productId: 'PRD-1001',
      productName: 'AeroKey Mechanical Keyboard 75%',
      productSku: 'AK-KB-075',
      type: 'order_deduction',
      quantity: 2,
      delta: -2,
      previousStock: 26,
      newStock: 24,
      reason: 'Order ORD-5006',
      note: 'Automatic stock deduction for customer order',
      referenceId: 'ORD-5006',
      timestamp: hoursAgoIso(3),
    },
    {
      id: 'ADJ-3004',
      productId: 'PRD-1004',
      productName: 'VoltDock 11-in-1 USB-C Hub',
      productSku: 'VD-AC-110',
      type: 'order_deduction',
      quantity: 1,
      delta: -1,
      previousStock: 5,
      newStock: 4,
      reason: 'Order ORD-5006',
      note: 'Automatic stock deduction for customer order',
      referenceId: 'ORD-5006',
      timestamp: hoursAgoIso(3),
    },
    {
      id: 'ADJ-3003',
      productId: 'PRD-1005',
      productName: 'SwiftDrive 2TB NVMe Portable SSD',
      productSku: 'SD-ST-2000',
      type: 'order_deduction',
      quantity: 3,
      delta: -3,
      previousStock: 3,
      newStock: 0,
      reason: 'Order ORD-5004',
      note: 'Automatic stock deduction for customer order',
      referenceId: 'ORD-5004',
      timestamp: hoursAgoIso(22),
    },
    {
      id: 'ADJ-3002',
      productId: 'PRD-1006',
      productName: 'ErgoGlide Vertical Wireless Mouse',
      productSku: 'EG-AC-050',
      type: 'order_restoration',
      quantity: 2,
      delta: 2,
      previousStock: 17,
      newStock: 19,
      reason: 'Cancelled Order ORD-5002',
      note: 'Stock automatically restored on cancellation',
      referenceId: 'ORD-5002',
      timestamp: hoursAgoIso(48),
    },
    {
      id: 'ADJ-3001',
      productId: 'PRD-1003',
      productName: 'LumenBar Monitor Light Bar',
      productSku: 'LB-LT-210',
      type: 'increase',
      quantity: 15,
      delta: 15,
      previousStock: 17,
      newStock: 32,
      reason: 'Supplier Restock',
      note: 'Quarterly warehouse shipment PO-882',
      referenceId: null,
      timestamp: hoursAgoIso(65),
    },
  ];

  const activities = [
    {
      id: 'ACT-7006',
      category: 'order',
      action: 'order_created',
      description: 'Created order ORD-5006 for Amina Rahman ($337.99, 3 units).',
      entityId: 'ORD-5006',
      timestamp: hoursAgoIso(3),
    },
    {
      id: 'ACT-7005',
      category: 'order',
      action: 'order_status_updated',
      description: 'Updated order ORD-5005 status from Pending to Processing.',
      entityId: 'ORD-5005',
      timestamp: hoursAgoIso(6),
    },
    {
      id: 'ACT-7004',
      category: 'order',
      action: 'order_status_updated',
      description: 'Updated order ORD-5004 status from Processing to Completed.',
      entityId: 'ORD-5004',
      timestamp: hoursAgoIso(12),
    },
    {
      id: 'ACT-7003',
      category: 'order',
      action: 'order_cancelled',
      description: 'Cancelled order ORD-5002 for Maya Lin and restored 3 unit(s) to stock.',
      entityId: 'ORD-5002',
      timestamp: hoursAgoIso(48),
    },
    {
      id: 'ACT-7002',
      category: 'inventory',
      action: 'stock_adjusted',
      description: 'Increased stock for LumenBar Monitor Light Bar (LB-LT-210) by +15 (17 → 32). Reason: Supplier Restock.',
      entityId: 'PRD-1003',
      timestamp: hoursAgoIso(65),
    },
    {
      id: 'ACT-7001',
      category: 'system',
      action: 'system_seeded',
      description: 'Initialized StockFlow workspace with sample inventory and order records.',
      entityId: null,
      timestamp: hoursAgoIso(75),
    },
  ];

  return { products, orders, adjustments, activities };
}

/**
 * Seed LocalStorage only on first launch (when INITIALIZED flag is absent).
 * @returns {boolean} true if seeded, false if already initialized
 */
export function seedIfEmpty() {
  if (readValue(STORAGE_KEYS.INITIALIZED) === 'true') {
    return false;
  }
  resetDemoData();
  return true;
}

/**
 * Clear application data (preserving theme) and load fresh demo data.
 */
export function resetDemoData() {
  clearAppData({ preserveTheme: true });
  const seed = buildSeedData();

  writeCollection(STORAGE_KEYS.PRODUCTS, seed.products);
  writeCollection(STORAGE_KEYS.ORDERS, seed.orders);
  writeCollection(STORAGE_KEYS.ADJUSTMENTS, seed.adjustments);
  writeCollection(STORAGE_KEYS.ACTIVITIES, seed.activities);
  writeValue(STORAGE_KEYS.INITIALIZED, 'true');

  return seed;
}
