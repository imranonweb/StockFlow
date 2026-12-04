import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { createMemoryStorage } from './helpers.js';
import { setStorageBackend } from '../js/data/storage.js';
import { seedIfEmpty } from '../js/data/seed.js';
import { escapeCsvCell, toCsv, parseCsv } from '../js/utils/csv.js';
import { getSmartLowStockAlerts, ALERT_SEVERITY } from '../js/services/alertService.js';
import {
  exportProductsCsv,
  exportInventoryHistoryCsv,
  exportOrdersCsv,
  getProductImportTemplateCsv,
  previewProductCsvImport,
  commitProductCsvImport,
} from '../js/services/csvService.js';
import { getAllProducts } from '../js/services/productService.js';
import { getActivities } from '../js/services/activityService.js';

describe('CSV Utilities (js/utils/csv.js)', () => {
  it('handles quoted commas, escaped quotes, CRLF/LF, and formula-injection guards', () => {
    // Formula injection defense on strings, while preserving negative numbers like -3
    assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
    assert.equal(escapeCsvCell('+CMD'), "'+CMD");
    assert.equal(escapeCsvCell(-3), '-3');
    assert.equal(escapeCsvCell('Desk, "Pro" Edition'), '"Desk, ""Pro"" Edition"');

    const csv = toCsv(
      ['Name', 'Note', 'Delta'],
      [['Keyboard, 75%', 'Includes "keycap" puller', -2]]
    );
    const parsed = parseCsv(csv);
    assert.equal(parsed.length, 2);
    assert.deepEqual(parsed[1], ['Keyboard, 75%', 'Includes "keycap" puller', '-2']);
  });
});

describe('Smart Low-Stock Alerts Service (js/services/alertService.js)', () => {
  beforeEach(() => {
    setStorageBackend(createMemoryStorage());
    seedIfEmpty();
  });

  it('prioritizes critical out-of-stock and high-velocity low-stock products with reorder quantities', () => {
    const alerts = getSmartLowStockAlerts();

    // Seed has 1 out-of-stock (PRD-1005) and 3 low-stock (PRD-1002, PRD-1004, PRD-1007)
    assert.equal(alerts.length, 4);
    assert.equal(alerts[0].productId, 'PRD-1005');
    assert.equal(alerts[0].severity, ALERT_SEVERITY.CRITICAL);
    assert.ok(alerts[0].suggestedReorderQty >= 10);

    // PRD-1002 has stock 5 and 5 recent units sold (ORD-5005 x2 + ORD-5001 x3) -> HIGH severity
    const headphonesAlert = alerts.find((a) => a.productId === 'PRD-1002');
    assert.ok(headphonesAlert);
    assert.equal(headphonesAlert.severity, ALERT_SEVERITY.HIGH);
    assert.equal(headphonesAlert.recentUnitsSold, 5);
    assert.ok(headphonesAlert.suggestedReorderQty >= 11);
  });
});

describe('CSV Export & Product Import Service (js/services/csvService.js)', () => {
  beforeEach(() => {
    setStorageBackend(createMemoryStorage());
    seedIfEmpty();
  });

  it('exports valid RFC-4180 CSV reports for products, inventory history, and orders', () => {
    const productsRows = parseCsv(exportProductsCsv());
    assert.equal(productsRows.length, 11); // 1 header + 10 seeded products
    assert.equal(productsRows[0][0], 'Product ID');

    const historyRows = parseCsv(exportInventoryHistoryCsv());
    assert.equal(historyRows.length, 6); // 1 header + 5 seeded adjustments

    const orderRows = parseCsv(exportOrdersCsv());
    assert.equal(orderRows.length, 7); // 1 header + 6 seeded orders

    const templateRows = parseCsv(getProductImportTemplateCsv());
    assert.equal(templateRows.length, 3); // 1 header + 2 sample products
  });

  it('validates CSV product imports row-by-row, catches catalog & in-file duplicate SKUs, and commits valid rows', () => {
    const mixedCsv = [
      'Product Name,SKU,Category,Unit Price,Qty,Threshold',
      'Cable Management Tray,CM-AC-010,Accessories,34.50,20,5',
      'Duplicate In File,cm-ac-010,Accessories,39.00,10,3', // Duplicate within CSV
      'Already In Catalog,AK-KB-075,Keyboards,99.00,5,2',   // Duplicate against seeded catalog
      'Bad Negative Stock,BN-001,Accessories,15.00,-4,2',   // Negative stock invalid
      '"Desk Mat, XL Wool",DM-AC-500,Accessories,45.00,18,6', // Valid quoted name
    ].join('\n');

    const preview = previewProductCsvImport(mixedCsv);
    assert.equal(preview.ok, true);
    assert.equal(preview.totalRows, 5);
    assert.equal(preview.validCount, 2);
    assert.equal(preview.invalidCount, 3);
    assert.match(preview.rows[1].errors.sku, /CSV row 2/i);
    assert.match(preview.rows[2].errors.sku, /already used/i);
    assert.ok(preview.rows[3].errors.stock);

    const beforeCount = getAllProducts().length;
    const committed = commitProductCsvImport(mixedCsv);
    assert.equal(committed.ok, true);
    assert.equal(committed.data.importedCount, 2);
    assert.equal(committed.data.skippedCount, 3);
    assert.equal(getAllProducts().length, beforeCount + 2);

    const latestActivity = getActivities({ limit: 1 })[0];
    assert.equal(latestActivity.action, 'products_csv_imported');
  });

  it('rejects CSV files missing required columns', () => {
    const badCsv = 'title,code\nItem A,SKU-1';
    const preview = previewProductCsvImport(badCsv);
    assert.equal(preview.ok, false);
    assert.match(preview.headerError, /Missing required CSV column/i);
  });
});
