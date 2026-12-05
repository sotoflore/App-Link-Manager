import { html, raw } from '../utils/dom.js';
import { modal } from '../components/modal.js';
import { COLLECTION_COLORS, toneVar } from '../constants/collection-colors.js';
import { validateName } from '../utils/validators.js';
import { field, formFooter, bindForm } from './form-helpers.js';

export function openCollectionForm({ collection, onSubmit }) {
  const isEdit = Boolean(collection);
  const v = { name: '', description: '', color: 'indigo', ...collection };

  modal.open({
    title: isEdit ? 'Editar colección' : 'Nueva colección',
    content: html`
      <form class="form" novalidate>
        <div class="modal__body form">
          ${field({
            label: 'Nombre',
            name: 'name',
            control: html`<input class="input" id="f-name" name="name" value="${v.name}" maxlength="80" placeholder="React, Diseño, Backend…" required autofocus />`,
          })}
          ${field({
            label: 'Descripción',
            name: 'description',
            control: html`<textarea class="textarea" id="f-description" name="description" maxlength="1000">${v.description}</textarea>`,
          })}
          <fieldset class="field" style="border: 0; padding: 0">
            <legend class="field__label">Color</legend>
            <div class="swatches mt-4" style="margin-top: var(--space-2)">
              ${COLLECTION_COLORS.map(
                (c) => html`
                  <label class="swatch" style="--tone: ${toneVar(c.id)}" title="${c.label}">
                    <input type="radio" name="color" value="${c.id}" aria-label="${c.label}" ${raw(c.id === v.color ? 'checked' : '')} />
                    <span></span>
                  </label>
                `
              )}
            </div>
          </fieldset>
        </div>
        ${formFooter(isEdit ? 'Guardar cambios' : 'Crear colección')}
      </form>
    `,
    onMount(dialog) {
      bindForm(dialog.querySelector('form'), {
        validate: validateName,
        transform: (data) => (isEdit ? { ...data, id: collection.id } : data),
        onSubmit,
      });
    },
  });
}
