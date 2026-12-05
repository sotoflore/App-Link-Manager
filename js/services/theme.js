import { CONFIG } from '../config.js';

const KEY = `${CONFIG.STORAGE_PREFIX}theme`;

export const theme = {
  get current() {
    return document.documentElement.dataset.theme || 'light';
  },
  toggle() {
    const next = this.current === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem(KEY, next);
    // Color de la barra del sistema en la app instalada.
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute('content', next === 'dark' ? '#0c0c0e' : '#f7f7f8');
    });
  },
};
