import { html } from '../utils/dom.js';
import { icon } from './icons.js';

const container = document.getElementById('toasts');
const ICONS = { success: 'check', error: 'alert', info: 'alert' };

function dismiss(el) {
  el.classList.add('is-leaving');
  el.addEventListener('transitionend', () => el.remove(), { once: true });
}

function show(message, type = 'info', duration = 3200, action = null) {
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.innerHTML = String(html`${icon(ICONS[type], 'sm')}<span>${message}</span>${
    action && html`<button class="toast__action" type="button">${action.label}</button>`
  }`);
  if (action) {
    el.querySelector('.toast__action').addEventListener('click', () => {
      dismiss(el);
      action.onClick();
    });
  }
  container.append(el);
  if (duration) setTimeout(() => dismiss(el), duration);
}

export const toast = {
  success: (message) => show(message, 'success'),
  error: (message) => show(message, 'error', 5000),
  info: (message) => show(message, 'info'),
  /** Toast persistente con un botón de acción (p. ej. "Actualizar"). */
  action: (message, label, onClick) => show(message, 'info', 0, { label, onClick }),
};
