import { html } from '../utils/dom.js';
import { modal } from '../components/modal.js';
import { validateName } from '../utils/validators.js';
import { field, formFooter, bindForm } from './form-helpers.js';

export function openCategoryForm({ category, collectionId, onSubmit }) {
  const isEdit = Boolean(category);

  modal.open({
    title: isEdit ? 'Renombrar categoría' : 'Nueva categoría',
    size: 'sm',
    content: html`
      <form class="form" novalidate>
        <div class="modal__body">
          ${field({
            label: 'Nombre',
            name: 'name',
            control: html`<input class="input" id="f-name" name="name" value="${category?.name || ''}" maxlength="80" placeholder="Hooks, Estado, Testing…" required autofocus />`,
          })}
        </div>
        ${formFooter(isEdit ? 'Guardar' : 'Crear categoría')}
      </form>
    `,
    onMount(dialog) {
      bindForm(dialog.querySelector('form'), {
        validate: validateName,
        transform: (data) => (isEdit ? { id: category.id, name: data.name } : { collectionId, name: data.name }),
        onSubmit,
      });
    },
  });
}
