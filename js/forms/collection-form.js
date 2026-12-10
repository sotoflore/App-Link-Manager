import { html, raw } from '../utils/dom.js';
import { modal } from '../components/modal.js';
import { icon } from '../components/icons.js';
import { COLLECTION_COLORS, toneVar, isCustomColor } from '../constants/collection-colors.js';
import { validateName } from '../utils/validators.js';
import { field, formFooter, bindForm } from './form-helpers.js';

export function openCollectionForm({ collection, onSubmit }) {
  const isEdit = Boolean(collection);
  const v = { name: '', description: '', color: 'indigo', ...collection };
  const isCustom = isCustomColor(v.color);
  const custom = isCustom ? v.color : '#4f46e5';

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
            <div class="swatches" style="margin-top: var(--space-2)">
              ${COLLECTION_COLORS.map(
                (c) => html`
                  <label class="swatch" style="--tone: ${toneVar(c.id)}" title="${c.label}">
                    <input type="radio" name="color" value="${c.id}" aria-label="${c.label}" ${raw(c.id === v.color ? 'checked' : '')} />
                    <span></span>
                  </label>
                `
              )}
              <label class="swatch swatch--custom" style="--tone: ${custom}" title="Color personalizado">
                <input type="radio" name="color" value="${custom}" aria-label="Color personalizado" data-custom-radio ${raw(isCustom ? 'checked' : '')} />
                <span>${icon('plus', 'sm')}</span>
                <input class="swatch__picker" type="color" value="${custom}" aria-label="Elegir color personalizado" tabindex="-1" data-custom-picker />
              </label>
            </div>
          </fieldset>
        </div>
        ${formFooter(isEdit ? 'Guardar cambios' : 'Crear colección')}
      </form>
    `,
    onMount(dialog) {
      // Color personalizado: el selector nativo alimenta la opción "+" de la paleta.
      const radio = dialog.querySelector('[data-custom-radio]');
      const picker = dialog.querySelector('[data-custom-picker]');
      const swatch = radio.closest('.swatch');
      radio.addEventListener('click', () => picker.click());
      picker.addEventListener('input', () => {
        radio.value = picker.value;
        radio.checked = true;
        swatch.style.setProperty('--tone', picker.value);
        swatch.classList.add('has-color');
      });
      if (isCustom) swatch.classList.add('has-color');

      bindForm(dialog.querySelector('form'), {
        validate: validateName,
        transform: (data) => (isEdit ? { ...data, id: collection.id } : data),
        onSubmit,
      });
    },
  });
}
