/**
 * Adaptador HTTP hacia el Web App de Google Apps Script.
 *
 * Se usa Content-Type text/plain para que sea una "simple request" y el
 * navegador no envíe preflight CORS (Apps Script no responde a OPTIONS).
 */
import { ApiError } from '../api-error.js';

/**
 * Normaliza la respuesta de error. Acepta ambos formatos:
 *   { ok: false, error: 'CODE', message: '...' }
 *   { ok: false, error: { code: 'CODE', message: '...' } }
 */
function toApiError(body) {
  const err = body?.error;
  if (err && typeof err === 'object') return new ApiError(String(err.code || 'SERVER_ERROR'), err.message);
  if (typeof err === 'string') return new ApiError(err, body.message);
  return new ApiError('SERVER_ERROR', 'Respuesta inesperada del servidor. Verifica la URL.');
}

export function createRemoteAdapter({ url, timeoutMs, getToken }) {
  async function call(action, payload = {}, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs || timeoutMs);

    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token: getToken(), action, payload }),
        redirect: 'follow',
        signal: controller.signal,
      });
    } catch (err) {
      throw new ApiError(err.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK');
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) throw new ApiError('NETWORK', `HTTP ${response.status}`);

    let body;
    try {
      body = await response.json();
    } catch {
      throw new ApiError('SERVER_ERROR', 'Respuesta inesperada del servidor. Verifica la URL.');
    }
    if (!body || body.ok !== true) throw toApiError(body);
    return body.data;
  }

  return { call };
}
