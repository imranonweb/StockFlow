/**
 * Accessible Toast Notification Component.
 */

import { escapeHtml } from '../utils/dom.js';
import { icon } from './icons.js';

const ICON_BY_TYPE = Object.freeze({
  success: 'checkCircle',
  error: 'xCircle',
  warning: 'alertTriangle',
  info: 'info',
});

const COLOR_BY_TYPE = Object.freeze({
  success: 'var(--color-success)',
  error: 'var(--color-danger)',
  warning: 'var(--color-warning)',
  info: 'var(--color-info)',
});

/**
 * Display a temporary toast message in #toast-root.
 * @param {string} message
 * @param {'success' | 'error' | 'warning' | 'info'} [type='info']
 * @param {number} [durationMs=3600]
 */
export function showToast(message, type = 'info', durationMs = 3600) {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const normalizedType = ICON_BY_TYPE[type] ? type : 'info';
  const toastEl = document.createElement('div');
  toastEl.className = `toast toast-${normalizedType}`;
  toastEl.setAttribute('role', normalizedType === 'error' ? 'alert' : 'status');

  toastEl.innerHTML = `
    <span style="color: ${COLOR_BY_TYPE[normalizedType]}; display: inline-flex; margin-top: 1px;">
      ${icon(ICON_BY_TYPE[normalizedType], 18)}
    </span>
    <span class="toast-message">${escapeHtml(message)}</span>
    <button type="button" class="btn btn-ghost btn-icon" style="width: 24px; height: 24px;" aria-label="Dismiss notification">
      ${icon('x', 14)}
    </button>
  `;

  const removeToast = () => {
    if (!toastEl.isConnected) return;
    toastEl.style.opacity = '0';
    toastEl.style.transform = 'translateY(6px)';
    toastEl.style.transition = 'opacity 150ms ease, transform 150ms ease';
    setTimeout(() => toastEl.remove(), 160);
  };

  const closeBtn = toastEl.querySelector('button');
  if (closeBtn) {
    closeBtn.addEventListener('click', removeToast);
  }

  root.appendChild(toastEl);

  if (durationMs > 0) {
    setTimeout(removeToast, durationMs);
  }
}

export const toastSuccess = (message) => showToast(message, 'success');
export const toastError = (message) => showToast(message, 'error', 4800);
export const toastWarning = (message) => showToast(message, 'warning', 4200);
export const toastInfo = (message) => showToast(message, 'info', 3200);
