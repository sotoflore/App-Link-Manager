/** Validaciones de dominio (espejo de las del backend para feedback inmediato). */

export function normalizeUrl(value) {
  const v = String(value || '').trim();
  if (!v) return '';
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

export function isValidUrl(value) {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.includes('.');
  } catch {
    return false;
  }
}

export function validateResource(data) {
  const errors = {};
  if (!data.title) errors.title = 'El título es obligatorio.';
  else if (data.title.length > 200) errors.title = 'Máximo 200 caracteres.';
  if (!data.url) errors.url = 'La URL es obligatoria.';
  else if (!isValidUrl(data.url)) errors.url = 'Introduce una URL válida (https://…).';
  if (data.description?.length > 1000) errors.description = 'Máximo 1000 caracteres.';
  return errors;
}

export function validateName(data) {
  const errors = {};
  if (!data.name) errors.name = 'El nombre es obligatorio.';
  else if (data.name.length > 80) errors.name = 'Máximo 80 caracteres.';
  return errors;
}
