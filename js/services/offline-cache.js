/**
 * Copia local de los últimos datos descargados, para consultar la biblioteca
 * sin conexión (modo lectura). Respeta la elección "Mantener la sesión":
 * si la sesión es temporal, la copia se borra al cerrar la pestaña.
 */
import { CONFIG } from '../config.js';

const KEY = `${CONFIG.STORAGE_PREFIX}snapshot`;

export const offlineCache = {
  save(data, persistent) {
    const snapshot = JSON.stringify({ savedAt: new Date().toISOString(), data });
    this.clear();
    try {
      (persistent ? localStorage : sessionStorage).setItem(KEY, snapshot);
    } catch {
      /* Almacenamiento lleno: la app sigue funcionando sin copia offline. */
    }
  },

  load() {
    const raw = sessionStorage.getItem(KEY) || localStorage.getItem(KEY);
    try {
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  clear() {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
  },
};
