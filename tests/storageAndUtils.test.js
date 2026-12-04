import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { createMemoryStorage } from './helpers.js';
import {
  STORAGE_KEYS,
  setStorageBackend,
  readCollection,
  writeCollection,
  readValue,
  writeValue,
  clearAppData,
} from '../js/data/storage.js';
import { seedIfEmpty, resetDemoData } from '../js/data/seed.js';
import {
  formatCurrency,
  roundCurrency,
  normalizeSku,
  formatRelativeTime,
  generateId,
} from '../js/utils/formatters.js';
import { escapeHtml } from '../js/utils/dom.js';
import {
  validateProductInput,
  validateStockAdjustmentInput,
  validateThresholdInput,
  validateOrderInput,
} from '../js/utils/validators.js';

describe('Storage Layer (js/data/storage.js)', () => {
  let memory;

  beforeEach(() => {
    memory = createMemoryStorage();
    setStorageBackend(memory);
  });

  it('persists and reads collections with defensive cloning', () => {
    const items = [{ id: 'PRD-1', name: 'Keyboard' }];
    writeCollection(STORAGE_KEYS.PRODUCTS, items);

    // Mutating caller input must not corrupt stored data
    items[0].name = 'Mutated';
    const loaded = readCollection(STORAGE_KEYS.PRODUCTS);
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].name, 'Keyboard');
  });

  it('recovers gracefully from corrupted JSON or non-array payloads', () => {
    memory.setItem(STORAGE_KEYS.PRODUCTS, '{not-valid-json');
    assert.deepEqual(readCollection(STORAGE_KEYS.PRODUCTS, []), []);

    memory.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify({ notAnArray: true }));
    assert.deepEqual(readCollection(STORAGE_KEYS.PRODUCTS, []), []);
  });

  it('surfaces storage write failures instead of silently ignoring them', () => {
    const tinyStorage = createMemoryStorage({ quotaBytes: 10 });
    setStorageBackend(tinyStorage);

    assert.throws(
      () => writeCollection(STORAGE_KEYS.PRODUCTS, [{ id: 'PRD-1', name: 'Too large' }]),
      /Failed to persist/
    );
  });

  it('clearAppData preserves theme by default', () => {
    writeValue(STORAGE_KEYS.THEME, 'dark');
    writeCollection(STORAGE_KEYS.PRODUCTS, [{ id: 'PRD-1' }]);

    clearAppData();
    assert.equal(readValue(STORAGE_KEYS.THEME), 'dark');
    assert.deepEqual(readCollection(STORAGE_KEYS.PRODUCTS), []);
  });
});

describe('Seed Data (js/data/seed.js)', () => {
  beforeEach(() => {
    setStorageBackend(createMemoryStorage());
  });

  it('seeds once when empty and does not overwrite existing data on reload', () => {
    assert.equal(seedIfEmpty(), true);
    const initialProducts = readCollection(STORAGE_KEYS.PRODUCTS);
    assert.ok(initialProducts.length >= 10);

    // Modify stored products to simulate user edits
    writeCollection(STORAGE_KEYS.PRODUCTS, [initialProducts[0]]);
    assert.equal(seedIfEmpty(), false);
    assert.equal(readCollection(STORAGE_KEYS.PRODUCTS).length, 1);

    // Explicit reset restores full demo dataset
    resetDemoData();
    assert.equal(readCollection(STORAGE_KEYS.PRODUCTS).length, initialProducts.length);
  });

  it('includes healthy, low-stock, and out-of-stock products plus all 4 order statuses', () => {
    seedIfEmpty();
    const products = readCollection(STORAGE_KEYS.PRODUCTS);
    const orders = readCollection(STORAGE_KEYS.ORDERS);

    assert.ok(products.some((p) => p.stock === 0), 'should include out-of-stock product');
    assert.ok(
      products.some((p) => p.stock > 0 && p.stock <= p.lowStockThreshold),
      'should include low-stock product'
    );
    assert.ok(
      products.some((p) => p.stock > p.lowStockThreshold),
      'should include healthy-stock product'
    );

    const statuses = new Set(orders.map((o) => o.status));
    for (const status of ['Pending', 'Processing', 'Completed', 'Cancelled']) {
      assert.ok(statuses.has(status), `should include ${status} order`);
    }
  });
});

describe('Formatters & DOM Utils', () => {
  it('handles currency rounding without IEEE-754 drift', () => {
    assert.equal(roundCurrency(0.1 + 0.2), 0.3);
    assert.equal(formatCurrency(1249.5), '$1,249.50');
  });

  it('normalizes SKUs consistently', () => {
    assert.equal(normalizeSku('  ak  kb 075 '), 'AK-KB-075');
  });

  it('formats relative time accurately', () => {
    const now = Date.parse('2026-12-04T12:00:00Z');
    assert.equal(formatRelativeTime('2026-12-04T11:59:30Z', now), 'Just now');
    assert.equal(formatRelativeTime('2026-12-04T11:45:00Z', now), '15m ago');
    assert.equal(formatRelativeTime('2026-12-04T09:00:00Z', now), '3h ago');
    assert.equal(formatRelativeTime('2026-12-02T12:00:00Z', now), '2d ago');
  });

  it('generates prefixed unique IDs', () => {
    const a = generateId('prd');
    const b = generateId('prd');
    assert.match(a, /^PRD-[A-Z0-9]+$/);
    assert.notEqual(a, b);
  });

  it('escapes HTML special characters to prevent XSS', () => {
    const dangerous = `<script>alert("xss" & '1')</script>`;
    assert.equal(
      escapeHtml(dangerous),
      '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;1&#39;)&lt;/script&gt;'
    );
  });
});

describe('Validators (js/utils/validators.js)', () => {
  it('validates product creation and blocks duplicate SKUs case-insensitively', () => {
    const existing = [{ id: 'PRD-1', name: 'Existing Item', sku: 'AK-KB-075' }];

    const duplicateResult = validateProductInput(
      {
        name: 'Another Keyboard',
        sku: ' ak-kb-075 ',
        category: 'Keyboards',
        price: 99.99,
        stock: 10,
        lowStockThreshold: 3,
      },
      existing
    );
    assert.equal(duplicateResult.valid, false);
    assert.match(duplicateResult.errors.sku, /already used/i);

    // Editing the SAME product with its own SKU should pass
    const editSameResult = validateProductInput(
      {
        name: 'Updated Keyboard',
        sku: 'ak-kb-075',
        category: 'Keyboards',
        price: 109.99,
        stock: 10,
        lowStockThreshold: 3,
      },
      existing,
      'PRD-1'
    );
    assert.equal(editSameResult.valid, true);
    assert.equal(editSameResult.sanitized.sku, 'AK-KB-075');
  });

  it('rejects negative stock, decimal stock, and non-positive prices', () => {
    const res = validateProductInput({
      name: 'X',
      sku: '',
      category: '',
      price: 0,
      stock: -2,
      lowStockThreshold: 1.5,
    });
    assert.equal(res.valid, false);
    assert.ok(res.errors.name);
    assert.ok(res.errors.sku);
    assert.ok(res.errors.category);
    assert.ok(res.errors.price);
    assert.ok(res.errors.stock);
    assert.ok(res.errors.lowStockThreshold);
  });

  it('blocks stock adjustments that would make stock negative', () => {
    const invalid = validateStockAdjustmentInput({
      type: 'decrease',
      quantity: 6,
      reason: 'Damaged',
      currentStock: 4,
    });
    assert.equal(invalid.valid, false);
    assert.match(invalid.errors.quantity, /Only 4 unit/);

    const valid = validateStockAdjustmentInput({
      type: 'decrease',
      quantity: 4,
      reason: 'Damaged',
      currentStock: 4,
    });
    assert.equal(valid.valid, true);
    assert.equal(valid.sanitized.delta, -4);
  });

  it('validates threshold and order inputs cleanly', () => {
    assert.equal(validateThresholdInput(0).valid, true);
    assert.equal(validateThresholdInput(-1).valid, false);
    assert.equal(validateThresholdInput(2.5).valid, false);

    const badOrder = validateOrderInput({
      customerName: 'A',
      customerEmail: 'not-an-email',
      items: [],
    });
    assert.equal(badOrder.valid, false);
    assert.ok(badOrder.errors.customerName);
    assert.ok(badOrder.errors.customerEmail);
    assert.ok(badOrder.errors.items);

    const goodOrder = validateOrderInput({
      customerName: 'Jane Doe',
      customerEmail: 'JANE@EXAMPLE.COM',
      items: [{ productId: 'PRD-1', quantity: 2 }],
    });
    assert.equal(goodOrder.valid, true);
    assert.equal(goodOrder.sanitized.customerEmail, 'jane@example.com');
  });
});
