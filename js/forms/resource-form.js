import { html, raw } from '../utils/dom.js';
import { modal } from '../components/modal.js';
import { TYPES_BY_GROUP, detectTypeFromUrl } from '../constants/resource-types.js';
import { validateResource, normalizeUrl } from '../utils/validators.js';
import { getDomain } from '../utils/format.js';
import { field, formFooter, bindForm } from './form-helpers.js';

const typeOptions = (selected) =>
  TYPES_BY_GROUP.map(
    (group) => html`
      <optgroup label="${group.label}">
        ${group.types.map((t) => html`<option value="${t.id}" ${raw(t.id === selected ? 'selected' : '')}>${t.label}</option>`)}
      </optgroup>
    `
  );

const option = (value, label, selected) =>
  html`<option value="${value}" ${raw(value === selected ? 'selected' : '')}>${label}</option>`;

const categoryOptions = (categories, selected) => [
  option('', 'Sin categoría', selected),
  ...categories.map((c) => option(c.id, c.name, selected)),
];

/**
 * @param {object} args
 * @param {object} [args.resource]   recurso a editar (omitir para crear)
 * @param {object} [args.defaults]   valores iniciales (p. ej. colección actual)
 * @param {Array}  args.collections
 * @param {(collectionId: string) => Array} args.getCategories
 * @param {(data: object) => Promise} args.onSubmit
 */
export function openResourceForm({ resource, defaults = {}, collections, getCategories, onSubmit }) {
  const isEdit = Boolean(resource);
  const v = { title: '', url: '', description: '', type: 'other', tags: '', favorite: false, collectionId: '', categoryId: '', ...defaults, ...resource };

  modal.open({
    title: isEdit ? 'Editar recurso' : 'Nuevo recurso',
    content: html`
      <form class="form" novalidate>
        <div class="modal__body form">
          ${field({
            label: 'URL',
            name: 'url',
            control: html`<input class="input" id="f-url" name="url" type="url" inputmode="url" value="${v.url}" placeholder="https://…" required autofocus />`,
          })}
          ${field({
            label: 'Título',
            name: 'title',
            control: html`<input class="input" id="f-title" name="title" value="${v.title}" maxlength="200" required />`,
          })}
          ${field({
            label: 'Descripción',
            name: 'description',
            control: html`<textarea class="textarea" id="f-description" name="description" maxlength="1000" placeholder="¿Por qué guardas este recurso?">${v.description}</textarea>`,
          })}
          <div class="form__row">
            ${field({
              label: 'Tipo de recurso',
              name: 'type',
              control: html`<select class="select" id="f-type" name="type">${typeOptions(v.type)}</select>`,
            })}
            ${field({
              label: 'Tags',
              name: 'tags',
              control: html`<input class="input" id="f-tags" name="tags" value="${v.tags}" placeholder="react, hooks" />`,
              hint: 'Separados por comas',
            })}
          </div>
          <div class="form__row">
            ${field({
              label: 'Colección',
              name: 'collectionId',
              control: html`<select class="select" id="f-collectionId" name="collectionId">
                ${option('', 'Sin colección', v.collectionId)}
                ${collections.map((c) => option(c.id, c.name, v.collectionId))}
              </select>`,
            })}
            ${field({
              label: 'Categoría',
              name: 'categoryId',
              control: html`<select class="select" id="f-categoryId" name="categoryId" ${raw(v.collectionId ? '' : 'disabled')}>
                ${categoryOptions(v.collectionId ? getCategories(v.collectionId) : [], v.categoryId)}
              </select>`,
            })}
          </div>
          <label class="checkbox">
            <input type="checkbox" name="favorite" ${raw(v.favorite ? 'checked' : '')} />
            Marcar como favorito
          </label>
        </div>
        ${formFooter(isEdit ? 'Guardar cambios' : 'Guardar recurso')}
      </form>
    `,
    onMount(dialog) {
      const form = dialog.querySelector('form');
      const { url, title, type, collectionId, categoryId } = form.elements;
      let typeTouched = isEdit;

      type.addEventListener('change', () => (typeTouched = true));

      // Sugerencias automáticas a partir de la URL.
      url.addEventListener('blur', () => {
        url.value = normalizeUrl(url.value);
        const detected = detectTypeFromUrl(url.value);
        if (!typeTouched && detected) type.value = detected;
        if (!title.value) title.value = getDomain(url.value);
      });

      // Las categorías dependen de la colección elegida.
      collectionId.addEventListener('change', () => {
        const categories = collectionId.value ? getCategories(collectionId.value) : [];
        categoryId.innerHTML = String(html`${categoryOptions(categories, '')}`);
        categoryId.disabled = !collectionId.value;
      });

      bindForm(form, {
        transform: (data) => ({
          ...data,
          url: normalizeUrl(data.url),
          categoryId: data.categoryId || '',
          ...(isEdit && { id: resource.id }),
        }),
        validate: validateResource,
        onSubmit,
      });
    },
  });
}
