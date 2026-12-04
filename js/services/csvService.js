/**
 * CSV Export & Product Import Service (Bonus Features — Pure / Zero DOM).
 *
 * Exports:
 *  - Products catalog report
 *  - Inventory stock adjustment ledger report
 *  - Orders report
 *  - Downloadable product import template
 *
 * Imports:
 *  - Row-by-row CSV product validation reusing validateProductInput()
 *  - Duplicate SKU detection against BOTH existing catalog AND earlier rows in the same CSV
 *  - Atomic batch commit of valid rows + Activity Log entry
 */

import { STORAGE_KEYS, writeCollection } from '../data/storage.js';
import { toCsv, parseCsv } from '../utils/csv.js';
import { generateId, normalizeSku, roundCurrency } from '../utils/formatters.js';
import { validateProductInput } from '../utils/validators.js';
import { getAllProducts } from './productService.js';
import { getStockStatus, getAdjustmentHistory } from './inventoryService.js';
import { getAllOrders } from './orderService.js';
import { ACTIVITY_CATEGORIES, logActivity } from './activityService.js';

const HEADER_ALIASES = Object.freeze({
  name: ['name', 'productname', 'product_name', 'title'],
  sku: ['sku', 'productsku', 'product_sku', 'code'],
  category: ['category', 'cat', 'group'],
  price: ['price', 'unitprice', 'unit_price', 'cost'],
  stock: ['stock', 'quantity', 'qty', 'stockquantity', 'stock_quantity'],
  lowStockThreshold: [
    'lowstockthreshold',
    'low_stock_threshold',
    'threshold',
    'reorderthreshold',
    'minstock',
    'min_stock',
  ],
});

/**
 * Normalize CSV header string for flexible matching.
 * @param {string} raw
 */
function normalizeHeaderKey(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

/**
 * Resolve column index map from CSV header row.
 * @param {string[]} headerRow
 */
function mapHeaders(headerRow) {
  const normalized = headerRow.map(normalizeHeaderKey);
  const indexMap = {};

  for (const [canonicalField, aliases] of Object.entries(HEADER_ALIASES)) {
    const idx = normalized.findIndex((h) => aliases.includes(h) || aliases.includes(h.replace(/_/g, '')));
    if (idx !== -1) {
      indexMap[canonicalField] = idx;
    }
  }

  const requiredFields = ['name', 'sku', 'category', 'price', 'stock'];
  const missing = requiredFields.filter((f) => indexMap[f] === undefined);

  return { indexMap, missing };
}

/**
 * Export all catalog products as CSV text.
 */
export function exportProductsCsv() {
  const products = getAllProducts();
  const headers = [
    'Product ID',
    'Name',
    'SKU',
    'Category',
    'Unit Price (USD)',
    'Stock',
    'Low-Stock Threshold',
    'Stock Status',
    'Updated At',
  ];

  const rows = products.map((p) => [
    p.id,
    p.name,
    p.sku,
    p.category,
    roundCurrency(p.price).toFixed(2),
    p.stock,
    p.lowStockThreshold,
    getStockStatus(p),
    p.updatedAt,
  ]);

  return toCsv(headers, rows);
}

/**
 * Export full inventory adjustment ledger as CSV text.
 */
export function exportInventoryHistoryCsv() {
  const entries = getAdjustmentHistory();
  const headers = [
    'Adjustment ID',
    'Timestamp',
    'Product Name',
    'SKU',
    'Movement Type',
    'Delta',
    'Previous Stock',
    'New Stock',
    'Reason',
    'Note',
    'Order Reference',
  ];

  const rows = entries.map((e) => [
    e.id,
    e.timestamp,
    e.productName,
    e.productSku,
    e.type,
    e.delta,
    e.previousStock,
    e.newStock,
    e.reason,
    e.note || '',
    e.referenceId || '',
  ]);

  return toCsv(headers, rows);
}

/**
 * Export all customer orders as CSV text.
 */
export function exportOrdersCsv() {
  const orders = getAllOrders();
  const headers = [
    'Order ID',
    'Created At',
    'Customer Name',
    'Customer Email',
    'Status',
    'SKU Count',
    'Total Units',
    'Items Summary',
    'Order Total (USD)',
    'Stock Restored',
    'Notes',
  ];

  const rows = orders.map((order) => {
    const items = order.items || [];
    const totalUnits = items.reduce((sum, it) => sum + Number(it.quantity || 0), 0);
    const summary = items
      .map((it) => `${it.productName} (${it.productSku}) x${it.quantity} @ $${roundCurrency(it.unitPrice).toFixed(2)}`)
      .join('; ');

    return [
      order.id,
      order.createdAt,
      order.customerName,
      order.customerEmail,
      order.status,
      items.length,
      totalUnits,
      summary,
      roundCurrency(order.total).toFixed(2),
      order.stockRestored ? 'Yes' : 'No',
      order.notes || '',
    ];
  });

  return toCsv(headers, rows);
}

/**
 * Generate a ready-to-use CSV template for product bulk import.
 */
export function getProductImportTemplateCsv() {
  const headers = ['name', 'sku', 'category', 'price', 'stock', 'lowStockThreshold'];
  const sampleRows = [
    ['ProStand Aluminum Laptop Riser', 'PS-AC-150', 'Accessories', '49.99', '25', '6'],
    ['ClearCast 1080p Streaming Webcam', 'CC-VD-108', 'Accessories', '89.50', '14', '5'],
  ];
  return toCsv(headers, sampleRows);
}

/**
 * Parse and validate a CSV string for product import WITHOUT mutating LocalStorage.
 * Catches missing headers, field errors, existing catalog SKU collisions, and
 * duplicate SKUs within the uploaded CSV file itself.
 *
 * @param {string} csvText
 */
export function previewProductCsvImport(csvText) {
  const matrix = parseCsv(csvText);

  if (matrix.length === 0) {
    return {
      ok: false,
      headerError: 'CSV content is empty. Upload a .csv file or paste CSV rows with a header line.',
      totalRows: 0,
      validCount: 0,
      invalidCount: 0,
      rows: [],
    };
  }

  const [headerRow, ...dataRows] = matrix;
  const { indexMap, missing } = mapHeaders(headerRow);

  if (missing.length > 0) {
    return {
      ok: false,
      headerError: `Missing required CSV column(s): ${missing.join(', ')}. Expected headers: name, sku, category, price, stock, lowStockThreshold.`,
      totalRows: 0,
      validCount: 0,
      invalidCount: 0,
      rows: [],
    };
  }

  if (dataRows.length === 0) {
    return {
      ok: false,
      headerError: 'CSV contains headers but no product rows to import.',
      totalRows: 0,
      validCount: 0,
      invalidCount: 0,
      rows: [],
    };
  }

  const existingProducts = getAllProducts();
  const seenBatchSkus = new Map();
  const evaluatedRows = [];
  let validCount = 0;
  let invalidCount = 0;

  for (let i = 0; i < dataRows.length; i += 1) {
    const rawCells = dataRows[i];
    const rowNumber = i + 2; // 1-based line number including header row

    const rawThreshold = indexMap.lowStockThreshold !== undefined
      ? rawCells[indexMap.lowStockThreshold]
      : '5';

    const candidate = {
      name: rawCells[indexMap.name] ?? '',
      sku: rawCells[indexMap.sku] ?? '',
      category: rawCells[indexMap.category] ?? '',
      price: rawCells[indexMap.price] ?? '',
      stock: rawCells[indexMap.stock] ?? '',
      lowStockThreshold: rawThreshold === '' || rawThreshold === undefined ? '5' : rawThreshold,
    };

    const validation = validateProductInput(candidate, existingProducts, null);
    const errors = { ...validation.errors };

    // Also guard against duplicate SKUs appearing twice inside the same CSV file
    const normalizedSku = normalizeSku(candidate.sku);
    if (normalizedSku && !errors.sku) {
      if (seenBatchSkus.has(normalizedSku)) {
        errors.sku = `Duplicate SKU "${normalizedSku}" already appears on CSV row ${seenBatchSkus.get(normalizedSku)}.`;
      } else {
        seenBatchSkus.set(normalizedSku, rowNumber);
      }
    }

    const isValid = Object.keys(errors).length === 0 && validation.sanitized !== null;
    if (isValid) {
      validCount += 1;
    } else {
      invalidCount += 1;
    }

    evaluatedRows.push({
      rowNumber,
      raw: candidate,
      valid: isValid,
      errors,
      sanitized: isValid ? validation.sanitized : null,
    });
  }

  return {
    ok: true,
    headerError: null,
    totalRows: evaluatedRows.length,
    validCount,
    invalidCount,
    rows: evaluatedRows,
  };
}

/**
 * Commit all valid rows from a CSV product import into LocalStorage and log activity.
 * @param {string} csvText
 */
export function commitProductCsvImport(csvText) {
  const preview = previewProductCsvImport(csvText);

  if (!preview.ok) {
    return { ok: false, error: preview.headerError || 'Invalid CSV file.' };
  }

  const validRows = preview.rows.filter((r) => r.valid && r.sanitized);
  if (validRows.length === 0) {
    return {
      ok: false,
      error: 'No valid product rows found to import. Fix the highlighted errors and try again.',
    };
  }

  const existingProducts = getAllProducts();
  const now = new Date().toISOString();

  const newProducts = validRows.map((row) => ({
    id: generateId('PRD'),
    ...row.sanitized,
    createdAt: now,
    updatedAt: now,
  }));

  writeCollection(STORAGE_KEYS.PRODUCTS, [...newProducts, ...existingProducts]);

  const skippedNote = preview.invalidCount > 0
    ? ` (${preview.invalidCount} invalid row${preview.invalidCount === 1 ? '' : 's'} skipped)`
    : '';

  logActivity({
    category: ACTIVITY_CATEGORIES.PRODUCT,
    action: 'products_csv_imported',
    entityId: null,
    description: `Imported ${newProducts.length} product${newProducts.length === 1 ? '' : 's'} via CSV${skippedNote}.`,
  });

  return {
    ok: true,
    data: {
      importedCount: newProducts.length,
      skippedCount: preview.invalidCount,
      importedProducts: newProducts,
    },
  };
}
