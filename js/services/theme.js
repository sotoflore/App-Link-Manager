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
  },
};
