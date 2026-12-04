/**
 * Accessible Modal & Destructive Confirmation Dialog Component.
 *
 * Features:
 *  - Semantic ARIA dialog attributes (role="dialog", aria-modal="true")
 *  - Backdrop click & Escape key dismissal
 *  - Focus restoration to trigger element on close
 *  - Promise-based confirmAction() for destructive operations
 */

import { escapeHtml } from '../utils/dom.js';
import { icon } from './icons.js';

let activeCleanup = null;

/**
 * Close any currently open modal immediately.
 */
export function closeModal() {
  if (typeof activeCleanup === 'function') {
    activeCleanup();
  }
}

/**
 * Open a modal dialog inside #modal-root.
 * @param {{
 *   title: string,
 *   bodyHtml: string,
 *   footerHtml?: string,
 *   size?: 'sm' | 'md' | 'lg',
 *   onMount?: (modalEl: HTMLElement, close: () => void) => void,
 *   onClose?: () => void
 * }} options
 */
export function openModal({
  title,
  bodyHtml,
  footerHtml = '',
  size = 'md',
  onMount,
  onClose,
}) {
  closeModal();

  const root = document.getElementById('modal-root');
  if (!root) {
    throw new Error('#modal-root element not found in DOM.');
  }

  const previouslyFocused = document.activeElement instanceof HTMLElement
    ? document.activeElement
    : null;

  const sizeClass = size === 'lg' ? 'modal-lg' : size === 'sm' ? 'modal-sm' : '';
  const titleId = `modal-title-${Date.now()}`;

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal ${sizeClass}" role="dialog" aria-modal="true" aria-labelledby="${titleId}" tabindex="-1">
      <div class="modal-header">
        <h2 id="${titleId}" class="modal-title">${escapeHtml(title)}</h2>
        <button type="button" class="btn btn-ghost btn-icon" data-modal-close aria-label="Close dialog">
          ${icon('x', 18)}
        </button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
    </div>
  `;

  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    activeCleanup = null;
    document.removeEventListener('keydown', handleKeydown);
    document.body.style.overflow = '';
    backdrop.remove();
    if (previouslyFocused && previouslyFocused.isConnected) {
      previouslyFocused.focus();
    }
    if (typeof onClose === 'function') {
      onClose();
    }
  };

  const handleKeydown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cleanup();
    }
  };

  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop || event.target.closest('[data-modal-close]')) {
      cleanup();
    }
  });

  document.addEventListener('keydown', handleKeydown);
  document.body.style.overflow = 'hidden';

  root.innerHTML = '';
  root.appendChild(backdrop);
  activeCleanup = cleanup;

  const modalEl = backdrop.querySelector('.modal');
  if (typeof onMount === 'function' && modalEl) {
    onMount(modalEl, cleanup);
  }

  // Focus first form field or dialog container for keyboard accessibility
  const firstFocusable = modalEl?.querySelector(
    'input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled), button[data-autofocus]'
  );
  if (firstFocusable instanceof HTMLElement) {
    firstFocusable.focus();
  } else if (modalEl instanceof HTMLElement) {
    modalEl.focus();
  }

  return { close: cleanup, modalEl };
}

/**
 * Show a confirmation dialog before destructive or irreversible actions.
 * @param {{
 *   title: string,
 *   message: string,
 *   confirmLabel?: string,
 *   cancelLabel?: string,
 *   variant?: 'danger' | 'primary'
 * }} options
 * @returns {Promise<boolean>}
 */
export function confirmAction({
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
}) {
  return new Promise((resolve) => {
    let resolved = false;
    const finish = (value) => {
      if (resolved) return;
      resolved = true;
      resolve(value);
    };

    const btnClass = variant === 'danger' ? 'btn-danger' : 'btn-primary';

    openModal({
      title,
      size: 'sm',
      bodyHtml: `<p class="text-secondary" style="line-height: 1.6;">${escapeHtml(message)}</p>`,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-confirm-cancel>${escapeHtml(cancelLabel)}</button>
        <button type="button" class="btn ${btnClass}" data-confirm-ok data-autofocus>${escapeHtml(confirmLabel)}</button>
      `,
      onMount: (modalEl, close) => {
        modalEl.querySelector('[data-confirm-cancel]')?.addEventListener('click', () => {
          finish(false);
          close();
        });
        modalEl.querySelector('[data-confirm-ok]')?.addEventListener('click', () => {
          finish(true);
          close();
        });
      },
      onClose: () => finish(false),
    });
  });
}
