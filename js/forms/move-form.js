import { html, raw } from '../utils/dom.js';
import { modal } from '../components/modal.js';
import { field, formFooter, bindForm } from './form-helpers.js';

const option = (value, label, selected) =>
  html`<option value="${value}" ${raw(value === selected ? 'selected' : '')}>${label}</option>`;

const categoryOptions = (categories, selected) => [
  option('', 'Sin categoría', selected),
  ...categories.map((c) => option(c.id, c.name, selected)),
];

/** Diálogo rápido para mover un recurso a una colección y categoría. */
export function openMoveForm({ resource, collections, getCategories, onSubmit }) {
  const validCollection = collections.some((c) => c.id === resource.collectionId) ? resource.collectionId : '';
  const initialCategories = validCollection ? getCategories(validCollection) : [];

  modal.open({
    title: 'Organizar recurso',
    size: 'sm',
    content: html`
      <form class="form" novalidate>
        <div class="modal__body form">
          <p class="modal__text truncate"><strong>${resource.title}</strong></p>
          ${field({
            label: 'Colección',
            name: 'collectionId',
            control: html`<select class="select" id="f-collectionId" name="collectionId" autofocus>
              ${option('', 'Sin colección (bandeja de entrada)', validCollection)}
              ${collections.map((c) => option(c.id, c.name, validCollection))}
            </select>`,
          })}
          ${field({
            label: 'Categoría',
            name: 'categoryId',
            control: html`<select class="select" id="f-categoryId" name="categoryId" ${raw(validCollection ? '' : 'disabled')}>
              ${categoryOptions(initialCategories, resource.categoryId)}
            </select>`,
          })}
        </div>
        ${formFooter('Mover')}
      </form>
    `,
    onMount(dialog) {
      const form = dialog.querySelector('form');
      const { collectionId, categoryId } = form.elements;
      collectionId.addEventListener('change', () => {
        const categories = collectionId.value ? getCategories(collectionId.value) : [];
        categoryId.innerHTML = String(html`${categoryOptions(categories, '')}`);
        categoryId.disabled = !collectionId.value;
      });
      bindForm(form, {
        transform: (data) => ({ collectionId: data.collectionId || '', categoryId: data.categoryId || '' }),
        onSubmit,
      });
    },
  });
}
