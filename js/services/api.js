/**
 * Punto único de acceso a la API. El cliente HTTP se crea en tiempo de
 * ejecución con la URL guardada en la sesión (introducida en el login).
 */
import { CONFIG } from '../config.js';
import { auth } from './auth.js';
import { ApiError } from './api-error.js';
import { createRemoteAdapter } from './adapters/remote-adapter.js';

let cached = { url: null, adapter: null };

function getAdapter() {
  const url = auth.getApiUrl();
  if (!url) throw new ApiError('UNAUTHORIZED', 'No hay un servidor configurado.');
  if (cached.url !== url) {
    cached = {
      url,
      adapter: createRemoteAdapter({ url, timeoutMs: CONFIG.REQUEST_TIMEOUT_MS, getToken: () => auth.getToken() }),
    };
  }
  return cached.adapter;
}

export const api = {
  /** @param {{ timeoutMs?: number }} [options] para operaciones lentas (importar, metadatos). */
  call: async (action, payload, options) => getAdapter().call(action, payload, options),
};
