/**
 * Modal sobre <dialog> nativo: foco atrapado, Esc y accesibilidad gratis.
 */
import { html, render, formToObject } from '../utils/dom.js';
import { icon } from './icons.js';

const dialog = document.getElementById('modal');
let onCloseCallback = null;

dialog.addEventListener('click', (event) => {
  // Clic en el backdrop (fuera del contenido) o en un botón de cierre.
  if (event.target === dialog || event.target.closest('[data-modal-close]')) close();
});

dialog.addEventListener('close', () => {
  const callback = onCloseCallback;
  onCloseCallback = null;
  dialog.innerHTML = '';
  callback?.();
});

function close() {
  if (dialog.open) dialog.close();
}

/**
 * @param {{ title: string, content: any, size?: 'sm', onMount?: (el: HTMLDialogElement) => void, onClose?: () => void }} options
 */
function open({ title, content, size, onMount, onClose }) {
  if (dialog.open) dialog.close();
  dialog.className = size ? `modal modal--${size}` : 'modal';
  render(
    dialog,
    html`
      <div class="modal__header">
        <h2 class="modal__title" id="modal-title">${title}</h2>
        <button class="icon-btn" type="button" data-modal-close aria-label="Cerrar">${icon('x')}</button>
      </div>
      ${content}
    `
  );
  onCloseCallback = onClose || null;
  dialog.showModal();
  onMount?.(dialog);
}

export const modal = { open, close };

/**
 * Diálogo de confirmación. Resuelve con `null` si se cancela o con los
 * valores de las opciones (checkbox) si se confirma.
 */
export function confirmDialog({ title, message, confirmLabel = 'Eliminar', danger = true, options = [] }) {
  return new Promise((resolve) => {
    let result = null;
    open({
      title,
      size: 'sm',
      content: html`
        <form method="dialog" class="modal__form" data-confirm-form>
          <div class="modal__body stack">
            <p class="modal__text">${message}</p>
            ${options.map(
              (opt) => html`<label class="checkbox mt-4"><input type="checkbox" name="${opt.name}" /> ${opt.label}</label>`
            )}
          </div>
          <div class="modal__footer">
            <button class="btn" type="button" data-modal-close>Cancelar</button>
            <button class="btn ${danger ? 'btn--danger' : 'btn--primary'}" type="submit" autofocus>${confirmLabel}</button>
          </div>
        </form>
      `,
      onMount(el) {
        el.querySelector('[data-confirm-form]').addEventListener('submit', (event) => {
          result = formToObject(event.target);
        });
      },
      onClose: () => resolve(result),
    });
  });
}
