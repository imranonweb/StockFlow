/**
 * Product Management View (15 Marks).
 *
 * Features:
 *  - Add, edit, and delete products (confirmation before delete)
 *  - Live search (without losing input focus), category filter, price/stock/name sorting
 *  - Inline field-level validation synced directly with validators.js
 *  - Stock status badges and quick link to Inventory stock adjustments
 */

import {
  getAllProducts,
  getCategories,
  getProductById,
  queryProducts,
  createProduct,
  updateProduct,
  deleteProduct,
} from '../services/productService.js';
import { getStockStatus, STOCK_STATUS } from '../services/inventoryService.js';
import {
  exportProductsCsv,
  getProductImportTemplateCsv,
  previewProductCsvImport,
  commitProductCsvImport,
} from '../services/csvService.js';
import { downloadCsvFile } from '../utils/csv.js';
import { escapeHtml, debounce } from '../utils/dom.js';
import { formatCurrency } from '../utils/formatters.js';
import { icon } from './icons.js';
import { openModal, confirmAction } from './modal.js';
import { toastSuccess, toastError } from './toast.js';

const viewState = {
  search: '',
  category: 'all',
  sortBy: 'newest',
};

/**
 * Render semantic stock status badge for a product.
 * @param {{ stock: number, lowStockThreshold: number }} product
 */
function renderStockBadge(product) {
  const status = getStockStatus(product);
  if (status === STOCK_STATUS.OUT_OF_STOCK) {
    return '<span class="badge badge-danger">Out of Stock</span>';
  }
  if (status === STOCK_STATUS.LOW_STOCK) {
    return '<span class="badge badge-warning">Low Stock</span>';
  }
  return '<span class="badge badge-success">In Stock</span>';
}

/**
 * Apply field-level validation errors onto a form inside a modal.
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

  const firstInvalid = form.querySelector('.is-invalid');
  if (firstInvalid instanceof HTMLElement) {
    firstInvalid.focus();
  }
}

/**
 * Open the Add or Edit Product modal.
 * @param {object | null} product
 * @param {() => void} onSaved
 */
function openProductFormModal(product, onSaved) {
  const isEdit = Boolean(product);
  const categories = getCategories();

  const bodyHtml = `
    <form id="product-form" novalidate>
      <div class="form-grid">
        <div class="form-group form-group-full">
          <label class="form-label" for="prod-name">Product Name <span class="required-mark">*</span></label>
          <input
            id="prod-name"
            name="name"
            type="text"
            class="form-input"
            placeholder="e.g., AeroKey Mechanical Keyboard 75%"
            value="${escapeHtml(product?.name ?? '')}"
            required
          />
          <span class="form-error" data-error-for="name"></span>
        </div>

        <div class="form-group">
          <label class="form-label" for="prod-sku">SKU <span class="required-mark">*</span></label>
          <input
            id="prod-sku"
            name="sku"
            type="text"
            class="form-input text-mono"
            placeholder="e.g., AK-KB-075"
            value="${escapeHtml(product?.sku ?? '')}"
            required
          />
          <span class="form-hint">Auto-normalized to uppercase; must be unique.</span>
          <span class="form-error" data-error-for="sku"></span>
        </div>

        <div class="form-group">
          <label class="form-label" for="prod-category">Category <span class="required-mark">*</span></label>
          <input
            id="prod-category"
            name="category"
            type="text"
            list="product-categories-datalist"
            class="form-input"
            placeholder="Select or type category"
            value="${escapeHtml(product?.category ?? '')}"
            required
          />
          <datalist id="product-categories-datalist">
            ${categories.map((cat) => `<option value="${escapeHtml(cat)}"></option>`).join('')}
          </datalist>
          <span class="form-error" data-error-for="category"></span>
        </div>

        <div class="form-group">
          <label class="form-label" for="prod-price">Unit Price (USD) <span class="required-mark">*</span></label>
          <input
            id="prod-price"
            name="price"
            type="number"
            step="0.01"
            min="0.01"
            inputmode="decimal"
            class="form-input tabular-nums"
            placeholder="0.00"
            value="${product ? escapeHtml(product.price) : ''}"
            required
          />
          ${isEdit ? '<span class="form-hint">Existing order prices remain unchanged.</span>' : ''}
          <span class="form-error" data-error-for="price"></span>
        </div>

        <div class="form-group">
          <label class="form-label" for="prod-stock">Stock Quantity <span class="required-mark">*</span></label>
          <input
            id="prod-stock"
            name="stock"
            type="number"
            step="1"
            min="0"
            inputmode="numeric"
            class="form-input tabular-nums"
            placeholder="0"
            value="${product ? escapeHtml(product.stock) : '0'}"
            required
          />
          <span class="form-error" data-error-for="stock"></span>
        </div>

        <div class="form-group form-group-full">
          <label class="form-label" for="prod-threshold">Low-Stock Alert Threshold <span class="required-mark">*</span></label>
          <input
            id="prod-threshold"
            name="lowStockThreshold"
            type="number"
            step="1"
            min="0"
            inputmode="numeric"
            class="form-input tabular-nums"
            placeholder="5"
            value="${product ? escapeHtml(product.lowStockThreshold) : '5'}"
            required
          />
          <span class="form-hint">Products at or below this quantity (and above 0) are flagged as Low Stock.</span>
          <span class="form-error" data-error-for="lowStockThreshold"></span>
        </div>
      </div>
    </form>
  `;

  const footerHtml = `
    <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
    <button type="submit" form="product-form" class="btn btn-primary">
      ${isEdit ? 'Save Changes' : 'Add Product'}
    </button>
  `;

  openModal({
    title: isEdit ? `Edit Product — ${product.sku}` : 'Add New Product',
    size: 'md',
    bodyHtml,
    footerHtml,
    onMount: (modalEl, close) => {
      const form = modalEl.querySelector('#product-form');
      if (!(form instanceof HTMLFormElement)) return;

      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const formData = new FormData(form);
        const payload = {
          name: formData.get('name'),
          sku: formData.get('sku'),
          category: formData.get('category'),
          price: formData.get('price'),
          stock: formData.get('stock'),
          lowStockThreshold: formData.get('lowStockThreshold'),
        };

        try {
          const result = isEdit
            ? updateProduct(product.id, payload)
            : createProduct(payload);

          if (!result.ok) {
            applyFormErrors(form, result.errors || {});
            toastError(result.error || 'Please fix the highlighted fields.');
            return;
          }

          close();
          toastSuccess(
            isEdit
              ? `Updated "${result.data.name}" (${result.data.sku}).`
              : `Added "${result.data.name}" (${result.data.sku}) to catalog.`
          );
          onSaved();
        } catch (error) {
          toastError(error.message || 'Failed to save product.');
        }
      });
    },
  });
}

/**
 * Render the Products table region only (keeps search input focused while typing).
 * @param {HTMLElement} tableRegion
 * @param {HTMLElement | null} countEl
 * @param {HTMLElement | null} clearBtn
 */
function renderProductsTable(tableRegion, countEl, clearBtn) {
  const allProducts = getAllProducts();
  const filtered = queryProducts(viewState);
  const hasFilters = Boolean(viewState.search.trim()) || viewState.category !== 'all';

  if (countEl) {
    countEl.textContent = `Showing ${filtered.length} of ${allProducts.length} product${allProducts.length === 1 ? '' : 's'}`;
  }
  if (clearBtn) {
    clearBtn.classList.toggle('is-hidden', !hasFilters);
  }

  if (allProducts.length === 0) {
    tableRegion.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">${icon('package', 22)}</div>
        <h3 class="empty-state-title">Your product catalog is empty</h3>
        <p class="empty-state-desc">Add your first product with a SKU, category, price, and starting stock level.</p>
        <button type="button" class="btn btn-primary btn-sm" data-prod-add>
          ${icon('plus', 14)}
          <span>Add Product</span>
        </button>
      </div>
    `;
    return;
  }

  if (filtered.length === 0) {
    tableRegion.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">${icon('search', 22)}</div>
        <h3 class="empty-state-title">No matching products</h3>
        <p class="empty-state-desc">Try adjusting your search keywords or category filter.</p>
        <button type="button" class="btn btn-secondary btn-sm" data-prod-clear-filters>
          Clear Filters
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
            <th>Product</th>
            <th>SKU</th>
            <th>Category</th>
            <th class="text-right">Price</th>
            <th class="text-right">Stock</th>
            <th>Status</th>
            <th class="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.map((product) => `
            <tr>
              <td data-label="Product">
                <div style="font-weight: 600; color: var(--color-text-primary);">${escapeHtml(product.name)}</div>
                <div class="text-muted" style="font-size: var(--text-xs);">Alert below or at ${product.lowStockThreshold} units</div>
              </td>
              <td data-label="SKU"><span class="text-mono">${escapeHtml(product.sku)}</span></td>
              <td data-label="Category"><span class="badge badge-neutral">${escapeHtml(product.category)}</span></td>
              <td data-label="Price" class="text-right tabular-nums" style="font-weight: 600;">${formatCurrency(product.price)}</td>
              <td data-label="Stock" class="text-right tabular-nums" style="font-weight: 600;">${product.stock}</td>
              <td data-label="Status">${renderStockBadge(product)}</td>
              <td data-label="Actions" class="text-right">
                <div class="table-actions">
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    data-prod-adjust="${escapeHtml(product.id)}"
                    title="Adjust stock in Inventory"
                    aria-label="Adjust stock for ${escapeHtml(product.name)}"
                  >
                    ${icon('sliders', 15)}
                  </button>
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    data-prod-edit="${escapeHtml(product.id)}"
                    title="Edit product"
                    aria-label="Edit ${escapeHtml(product.name)}"
                  >
                    ${icon('edit', 15)}
                  </button>
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    style="color: var(--color-danger);"
                    data-prod-delete="${escapeHtml(product.id)}"
                    title="Delete product"
                    aria-label="Delete ${escapeHtml(product.name)}"
                  >
                    ${icon('trash', 15)}
                  </button>
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

/**
 * Rebuild the category filter <select> options without losing selected category if still valid.
 * @param {HTMLSelectElement | null} selectEl
 */
function syncCategoryOptions(selectEl) {
  if (!selectEl) return;
  const categories = getCategories();
  if (viewState.category !== 'all' && !categories.includes(viewState.category)) {
    viewState.category = 'all';
  }
  selectEl.innerHTML = `
    <option value="all">All Categories</option>
    ${categories
      .map((cat) => `<option value="${escapeHtml(cat)}" ${viewState.category === cat ? 'selected' : ''}>${escapeHtml(cat)}</option>`)
      .join('')}
  `;
}

/**
 * Open the CSV Product Import modal with template download, file upload / paste,
 * and live row-by-row validation preview before committing.
 * @param {() => void} onImported
 */
function openCsvImportModal(onImported) {
  const bodyHtml = `
    <div style="display: flex; flex-direction: column; gap: var(--space-4);">
      <div style="display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap; padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--color-bg-subtle); border: 1px solid var(--color-border);">
        <div style="font-size: var(--text-xs); color: var(--color-text-secondary);">
          Required columns: <span class="text-mono">name, sku, category, price, stock</span> (optional: <span class="text-mono">lowStockThreshold</span>)
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="csv-download-template-btn">
          ${icon('download', 14)}
          <span>Sample CSV</span>
        </button>
      </div>

      <div class="form-group">
        <label class="form-label" for="csv-file-input">Upload CSV File</label>
        <input id="csv-file-input" type="file" accept=".csv,text/csv" class="form-input" />
      </div>

      <div class="form-group">
        <label class="form-label" for="csv-text-input">Or Paste CSV Content</label>
        <textarea
          id="csv-text-input"
          class="form-textarea text-mono"
          style="min-height: 110px;"
          placeholder="name,sku,category,price,stock,lowStockThreshold&#10;ProStand Laptop Riser,PS-AC-150,Accessories,49.99,25,6"
        ></textarea>
      </div>

      <div id="csv-preview-region"></div>
    </div>
  `;

  const footerHtml = `
    <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
    <button type="button" class="btn btn-primary" id="csv-commit-btn" disabled>Import Valid Products</button>
  `;

  openModal({
    title: 'Import Products from CSV',
    size: 'lg',
    bodyHtml,
    footerHtml,
    onMount: (modalEl, close) => {
      const templateBtn = modalEl.querySelector('#csv-download-template-btn');
      const fileInput = modalEl.querySelector('#csv-file-input');
      const textInput = modalEl.querySelector('#csv-text-input');
      const previewRegion = modalEl.querySelector('#csv-preview-region');
      const commitBtn = modalEl.querySelector('#csv-commit-btn');

      const updatePreview = () => {
        const raw = textInput?.value ?? '';
        if (!raw.trim()) {
          previewRegion.innerHTML = '';
          if (commitBtn) {
            commitBtn.disabled = true;
            commitBtn.textContent = 'Import Valid Products';
          }
          return;
        }

        const preview = previewProductCsvImport(raw);
        if (!preview.ok) {
          previewRegion.innerHTML = `
            <div style="padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--color-danger-soft); border: 1px solid var(--color-danger-border); color: var(--color-danger); font-size: var(--text-sm);">
              ${escapeHtml(preview.headerError)}
            </div>
          `;
          if (commitBtn) {
            commitBtn.disabled = true;
            commitBtn.textContent = 'Import Valid Products';
          }
          return;
        }

        if (commitBtn) {
          commitBtn.disabled = preview.validCount === 0;
          commitBtn.textContent = `Import ${preview.validCount} Valid Product${preview.validCount === 1 ? '' : 's'}`;
        }

        previewRegion.innerHTML = `
          <div style="display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-bottom: var(--space-2);">
            <span class="badge badge-neutral">${preview.totalRows} row${preview.totalRows === 1 ? '' : 's'} parsed</span>
            <span class="badge badge-success">${preview.validCount} valid</span>
            ${preview.invalidCount > 0 ? `<span class="badge badge-danger">${preview.invalidCount} invalid (will be skipped)</span>` : ''}
          </div>
          <div class="table-wrapper" style="max-height: 220px; border: 1px solid var(--color-border); border-radius: var(--radius-md);">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Product</th>
                  <th>SKU</th>
                  <th class="text-right">Price</th>
                  <th class="text-right">Stock</th>
                  <th>Validation</th>
                </tr>
              </thead>
              <tbody>
                ${preview.rows.map((row) => {
                  const errorMsg = Object.values(row.errors).join(' ');
                  return `
                    <tr>
                      <td class="tabular-nums text-muted">#${row.rowNumber}</td>
                      <td>${escapeHtml(row.raw.name || '—')}</td>
                      <td class="text-mono">${escapeHtml(row.sanitized?.sku || row.raw.sku || '—')}</td>
                      <td class="text-right tabular-nums">${row.sanitized ? formatCurrency(row.sanitized.price) : escapeHtml(row.raw.price || '—')}</td>
                      <td class="text-right tabular-nums">${row.sanitized ? row.sanitized.stock : escapeHtml(row.raw.stock || '—')}</td>
                      <td>
                        ${row.valid
                          ? '<span class="badge badge-success">Ready</span>'
                          : `<span class="text-secondary" style="color: var(--color-danger); font-size: var(--text-xs);">${escapeHtml(errorMsg)}</span>`}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `;
      };

      templateBtn?.addEventListener('click', () => {
        downloadCsvFile('stockflow-product-import-template.csv', getProductImportTemplateCsv());
        toastSuccess('Downloaded sample CSV template.');
      });

      fileInput?.addEventListener('change', () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          if (textInput) {
            textInput.value = String(reader.result || '');
            updatePreview();
          }
        };
        reader.onerror = () => toastError('Could not read selected CSV file.');
        reader.readAsText(file);
      });

      textInput?.addEventListener('input', debounce(updatePreview, 180));

      commitBtn?.addEventListener('click', () => {
        try {
          const result = commitProductCsvImport(textInput?.value ?? '');
          if (!result.ok) {
            toastError(result.error || 'CSV import failed.');
            return;
          }
          close();
          const { importedCount, skippedCount } = result.data;
          toastSuccess(
            `Imported ${importedCount} product${importedCount === 1 ? '' : 's'}${skippedCount > 0 ? ` (${skippedCount} invalid skipped)` : ''}.`
          );
          onImported();
        } catch (error) {
          toastError(error.message || 'Failed to import CSV products.');
        }
      });
    },
  });
}

/**
 * Render the Product Management view.
 * @param {HTMLElement} container
 * @param {{ topbarActionsEl: HTMLElement | null, navigateTo: Function, updateSidebarAlerts: Function }} context
 */
export function renderProductsView(container, { params, topbarActionsEl, navigateTo, updateSidebarAlerts }) {
  const triggerAddProduct = () => {
    openProductFormModal(null, () => {
      syncCategoryOptions(categorySelect);
      renderProductsTable(tableRegion, countEl, clearBtn);
      updateSidebarAlerts();
    });
  };

  const triggerImportCsv = () => {
    openCsvImportModal(() => {
      syncCategoryOptions(categorySelect);
      renderProductsTable(tableRegion, countEl, clearBtn);
      updateSidebarAlerts();
    });
  };

  const triggerExportCsv = () => {
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      downloadCsvFile(`stockflow-products-${stamp}.csv`, exportProductsCsv());
      toastSuccess('Exported products report to CSV.');
    } catch (error) {
      toastError(error.message || 'Failed to export products CSV.');
    }
  };

  if (topbarActionsEl) {
    topbarActionsEl.innerHTML = `
      <button type="button" class="btn btn-secondary btn-sm" id="prod-topbar-import-btn" title="Import products from CSV">
        ${icon('upload', 15)}
        <span class="hide-xs">Import CSV</span>
      </button>
      <button type="button" class="btn btn-secondary btn-sm" id="prod-topbar-export-btn" title="Export products report as CSV">
        ${icon('download', 15)}
        <span class="hide-xs">Export CSV</span>
      </button>
      <button type="button" class="btn btn-primary btn-sm" id="prod-topbar-add-btn">
        ${icon('plus', 15)}
        <span>Add Product</span>
      </button>
    `;
    topbarActionsEl.querySelector('#prod-topbar-import-btn')?.addEventListener('click', triggerImportCsv);
    topbarActionsEl.querySelector('#prod-topbar-export-btn')?.addEventListener('click', triggerExportCsv);
    topbarActionsEl.querySelector('#prod-topbar-add-btn')?.addEventListener('click', triggerAddProduct);
  }

  container.innerHTML = `
    <div class="view-stack">
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Product Catalog</h2>
            <p class="card-subtitle" id="products-count-label">Loading catalog...</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm is-hidden" id="products-clear-filters-btn">
            Clear filters
          </button>
        </div>

        <div class="card-body" style="padding-bottom: var(--space-3);">
          <div class="toolbar" style="margin-bottom: 0;">
            <div class="toolbar-group">
              <div class="search-field">
                <span class="search-field-icon">${icon('search', 15)}</span>
                <input
                  id="products-search-input"
                  type="search"
                  class="form-input"
                  placeholder="Search name, SKU, or category..."
                  value="${escapeHtml(viewState.search)}"
                  aria-label="Search products"
                />
              </div>

              <select id="products-category-select" class="form-select" style="width: auto; min-width: 165px;" aria-label="Filter by category"></select>

              <select id="products-sort-select" class="form-select" style="width: auto; min-width: 185px;" aria-label="Sort products">
                <option value="newest" ${viewState.sortBy === 'newest' ? 'selected' : ''}>Sort: Newest Added</option>
                <option value="name_asc" ${viewState.sortBy === 'name_asc' ? 'selected' : ''}>Name: A → Z</option>
                <option value="name_desc" ${viewState.sortBy === 'name_desc' ? 'selected' : ''}>Name: Z → A</option>
                <option value="price_asc" ${viewState.sortBy === 'price_asc' ? 'selected' : ''}>Price: Low → High</option>
                <option value="price_desc" ${viewState.sortBy === 'price_desc' ? 'selected' : ''}>Price: High → Low</option>
                <option value="stock_asc" ${viewState.sortBy === 'stock_asc' ? 'selected' : ''}>Stock: Low → High</option>
                <option value="stock_desc" ${viewState.sortBy === 'stock_desc' ? 'selected' : ''}>Stock: High → Low</option>
              </select>
            </div>
          </div>
        </div>

        <div id="products-table-region" class="card-body card-body-flush" style="border-top: 1px solid var(--color-border);"></div>
      </section>
    </div>
  `;

  const viewRoot = container.querySelector('.view-stack');
  const searchInput = viewRoot.querySelector('#products-search-input');
  const categorySelect = viewRoot.querySelector('#products-category-select');
  const sortSelect = viewRoot.querySelector('#products-sort-select');
  const clearBtn = viewRoot.querySelector('#products-clear-filters-btn');
  const countEl = viewRoot.querySelector('#products-count-label');
  const tableRegion = viewRoot.querySelector('#products-table-region');

  syncCategoryOptions(categorySelect);
  renderProductsTable(tableRegion, countEl, clearBtn);

  const resetFilters = () => {
    viewState.search = '';
    viewState.category = 'all';
    if (searchInput) searchInput.value = '';
    if (categorySelect) categorySelect.value = 'all';
    renderProductsTable(tableRegion, countEl, clearBtn);
  };

  const handleSearch = debounce(() => {
    viewState.search = searchInput?.value ?? '';
    renderProductsTable(tableRegion, countEl, clearBtn);
  }, 150);

  searchInput?.addEventListener('input', handleSearch);

  categorySelect?.addEventListener('change', () => {
    viewState.category = categorySelect.value;
    renderProductsTable(tableRegion, countEl, clearBtn);
  });

  sortSelect?.addEventListener('change', () => {
    viewState.sortBy = sortSelect.value;
    renderProductsTable(tableRegion, countEl, clearBtn);
  });

  clearBtn?.addEventListener('click', resetFilters);

  // Scoped event delegation on .view-stack (zero listener leaks)
  viewRoot.addEventListener('click', async (event) => {
    if (event.target.closest('[data-prod-add]')) {
      triggerAddProduct();
      return;
    }

    if (event.target.closest('[data-prod-clear-filters]')) {
      resetFilters();
      return;
    }

    const adjustBtn = event.target.closest('[data-prod-adjust]');
    if (adjustBtn) {
      navigateTo('inventory', { adjust: adjustBtn.dataset.prodAdjust });
      return;
    }

    const editBtn = event.target.closest('[data-prod-edit]');
    if (editBtn) {
      const product = getProductById(editBtn.dataset.prodEdit);
      if (!product) {
        toastError('Product not found.');
        return;
      }
      openProductFormModal(product, () => {
        syncCategoryOptions(categorySelect);
        renderProductsTable(tableRegion, countEl, clearBtn);
        updateSidebarAlerts();
      });
      return;
    }

    const deleteBtn = event.target.closest('[data-prod-delete]');
    if (deleteBtn) {
      const product = getProductById(deleteBtn.dataset.prodDelete);
      if (!product) {
        toastError('Product not found.');
        return;
      }

      const confirmed = await confirmAction({
        title: 'Delete Product?',
        message: `Remove "${product.name}" (${product.sku}) from the active catalog? Historical orders will retain their original snapshotted pricing and item details.`,
        confirmLabel: 'Delete Product',
        cancelLabel: 'Cancel',
        variant: 'danger',
      });

      if (!confirmed) return;

      try {
        const result = deleteProduct(product.id);
        if (!result.ok) {
          toastError(result.error || 'Could not delete product.');
          return;
        }
        toastSuccess(`Deleted "${product.name}" (${product.sku}).`);
        syncCategoryOptions(categorySelect);
        renderProductsTable(tableRegion, countEl, clearBtn);
        updateSidebarAlerts();
      } catch (error) {
        toastError(error.message || 'Failed to delete product.');
      }
    }
  });

  if (params?.get('action') === 'new') {
    window.history.replaceState(null, '', '#products');
    triggerAddProduct();
  }
}
