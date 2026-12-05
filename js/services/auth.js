/**
 * Sesión: token de acceso + URL del Web App.
 * - Token: "Recordar" → localStorage; si no → sessionStorage (se borra al cerrar la pestaña).
 * - URL del servidor: no es secreta; se guarda para no pedirla en cada acceso.
 */
import { CONFIG } from '../config.js';

const TOKEN_KEY = `${CONFIG.STORAGE_PREFIX}token`;
const URL_KEY = `${CONFIG.STORAGE_PREFIX}apiUrl`;

/** Valida la URL del Web App. Devuelve un mensaje de error o '' si es válida. */
export function validateApiUrl(value) {
  if (!value) return 'Introduce la URL del servidor.';
  let url;
  try {
    url = new URL(value);
  } catch {
    return 'Introduce una URL válida.';
  }
  const valid = url.protocol === 'https:' && url.hostname === CONFIG.ALLOWED_API_HOST && /\/exec$/.test(url.pathname);
  return valid ? '' : 'La URL del servidor no es válida.';
}

export const auth = {
  getToken() {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || '';
  },

  getApiUrl() {
    return localStorage.getItem(URL_KEY) || '';
  },

  setSession({ token, apiUrl, remember }) {
    this.clear();
    (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
    localStorage.setItem(URL_KEY, apiUrl);
  },

  /** Cierra sesión: borra el token pero conserva la URL para el próximo acceso. */
  clear() {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
  },

  /** true si el usuario eligió "Mantener la sesión iniciada". */
  isPersistent() {
    return Boolean(localStorage.getItem(TOKEN_KEY));
  },

  isAuthenticated() {
    return Boolean(this.getToken() && this.getApiUrl());
  },
};
