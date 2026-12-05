import { html } from '../utils/dom.js';
import { icon } from './icons.js';

const container = document.getElementById('toasts');
const ICONS = { success: 'check', error: 'alert', info: 'alert' };

function show(message, type = 'info', duration = 3200) {
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.innerHTML = String(html`${icon(ICONS[type], 'sm')}<span>${message}</span>`);
  container.append(el);
  setTimeout(() => {
    el.classList.add('is-leaving');
    el.addEventListener('transitionend', () => el.remove(), { once: true });
  }, duration);
}

export const toast = {
  success: (message) => show(message, 'success'),
  error: (message) => show(message, 'error', 5000),
  info: (message) => show(message, 'info'),
};
