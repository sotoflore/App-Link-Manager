/**
 * Configuración de la aplicación.
 * La URL del servidor y la clave de acceso NO van en el código: se introducen
 * en la pantalla de inicio de sesión.
 */
export const CONFIG = Object.freeze({
  APP_NAME: 'LinkManager',
  STORAGE_PREFIX: 'lm:',
  REQUEST_TIMEOUT_MS: 20000,
  /** Solo se permite enviar el token a este host (evita filtrarlo a otro servidor). */
  ALLOWED_API_HOST: 'script.google.com',
});
