const MESSAGES = {
  UNAUTHORIZED: 'Clave de acceso incorrecta.',
  TOO_MANY_ATTEMPTS: 'Demasiados intentos fallidos. Espera unos minutos.',
  NETWORK: 'No se pudo conectar con el servidor.',
  TIMEOUT: 'El servidor tardó demasiado en responder.',
  VALIDATION: 'Revisa los datos introducidos.',
  NOT_FOUND: 'El elemento ya no existe.',
  SERVER_ERROR: 'Error en el servidor.',
};

export class ApiError extends Error {
  constructor(code, message) {
    super(message || MESSAGES[code] || 'Error desconocido');
    this.name = 'ApiError';
    this.code = code;
  }

  get isAuthError() {
    return this.code === 'UNAUTHORIZED' || this.code === 'TOO_MANY_ATTEMPTS';
  }
}
