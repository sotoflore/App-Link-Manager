/**
 * Utilidades de DOM y plantillas seguras.
 * `html` escapa automáticamente toda interpolación salvo que venga de `html`/`raw`,
 * lo que previene XSS al renderizar datos del usuario.
 */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);

class SafeHtml {
  constructor(value) {
    this.value = value;
  }
  toString() {
    return this.value;
  }
}

/** Marca un string como HTML confiable (usar solo con contenido propio). */
export const raw = (value) => new SafeHtml(String(value));

function serialize(value) {
  if (value == null || value === false) return '';
  if (Array.isArray(value)) return value.map(serialize).join('');
  if (value instanceof SafeHtml) return value.value;
  return escapeHtml(value);
}

/** Tagged template que escapa las interpolaciones. */
export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += serialize(values[i]) + strings[i + 1];
  return new SafeHtml(out);
}

export const $ = (selector, ctx = document) => ctx.querySelector(selector);
export const $$ = (selector, ctx = document) => Array.from(ctx.querySelectorAll(selector));

/** Acepta una plantilla o una lista de plantillas (nunca une con comas). */
export function render(target, template) {
  target.innerHTML = serialize(template);
}

/** Lee un formulario como objeto plano (checkboxes → boolean). */
export function formToObject(form) {
  const data = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') data[el.name] = el.checked;
    else if (el.type === 'radio') {
      if (el.checked) data[el.name] = el.value;
    } else data[el.name] = el.value.trim();
  }
  return data;
}

/** Muestra errores de validación en los campos de un formulario. */
export function showFieldErrors(form, errors = {}) {
  for (const el of form.elements) {
    if (!el.name) continue;
    const message = errors[el.name] || '';
    const errorEl = form.querySelector(`[data-error-for="${el.name}"]`);
    if (errorEl) errorEl.textContent = message;
    if (message) el.setAttribute('aria-invalid', 'true');
    else el.removeAttribute('aria-invalid');
  }
  const first = Object.keys(errors)[0];
  if (first) form.elements[first]?.focus();
}

export function setLoading(button, loading) {
  if (!button) return;
  button.disabled = loading;
  button.classList.toggle('is-loading', loading);
}

export function debounce(fn, wait = 200) {
  let id;
  return (...args) => {
    clearTimeout(id);
    id = setTimeout(() => fn(...args), wait);
  };
}
