import { html, formToObject, showFieldErrors, setLoading } from '../utils/dom.js';

export const field = ({ label, name, control, hint = '' }) => html`
  <div class="field">
    <label class="field__label" for="f-${name}">${label}</label>
    ${control}
    ${hint && html`<p class="field__hint">${hint}</p>`}
    <p class="field__error" data-error-for="${name}"></p>
  </div>
`;

export const formFooter = (submitLabel) => html`
  <div class="modal__footer">
    <button class="btn" type="button" data-modal-close>Cancelar</button>
    <button class="btn btn--primary" type="submit">${submitLabel}</button>
  </div>
`;

/**
 * Conecta el submit de un formulario: valida, muestra errores, gestiona
 * el estado de carga y delega el guardado en `onSubmit`.
 */
export function bindForm(form, { validate, transform = (d) => d, onSubmit }) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = transform(formToObject(form));
    const errors = validate ? validate(data) : {};
    showFieldErrors(form, errors);
    if (Object.keys(errors).length) return;

    const button = form.querySelector('[type="submit"]');
    setLoading(button, true);
    try {
      await onSubmit(data);
    } catch {
      /* El error ya se notificó al usuario; el formulario sigue abierto. */
    } finally {
      if (button.isConnected) setLoading(button, false);
    }
  });
}
