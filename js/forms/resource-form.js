import { html, raw } from '../utils/dom.js';
import { modal } from '../components/modal.js';
import { icon } from '../components/icons.js';
import { TYPES_BY_GROUP, detectTypeFromUrl } from '../constants/resource-types.js';
import { validateResource, normalizeUrl, isValidUrl } from '../utils/validators.js';
import { getDomain, formatRelative, safeUrl } from '../utils/format.js';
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

/** Aviso de link ya guardado (activo o en la papelera). */
const duplicateNotice = ({ resource, inTrash, collection }, strong) => html`
  <div class="notice notice--warning ${strong ? 'notice--strong' : ''}" role="status">
    ${icon('alert', 'sm')}
    <div class="notice__body">
      <p><strong>${inTrash ? 'Este link está en la papelera' : 'Ya guardaste este link'}:</strong> ${resource.title}</p>
      <p class="notice__meta">${collection ? `En ${collection.name} · ` : inTrash ? '' : 'Sin colección · '}añadido ${formatRelative(resource.createdAt)}</p>
      ${strong && html`<p class="notice__meta">Pulsa de nuevo el botón para guardarlo igualmente.</p>`}
    </div>
    <button class="btn btn--sm" type="button" data-duplicate-open>${inTrash ? html`${icon('restore', 'sm')} Restaurar` : 'Abrir'}</button>
  </div>
`;

const imagePreview = (src) => html`
  <div class="link-preview__image">
    <img src="${safeUrl(src)}" alt="" referrerpolicy="no-referrer" data-hide-on-error />
    <button class="icon-btn link-preview__remove" type="button" data-image-remove aria-label="Quitar imagen" title="Quitar imagen">${icon('x', 'sm')}</button>
  </div>
`;

/**
 * @param {object} args
 * @param {object} [args.resource]   recurso a editar (omitir para crear)
 * @param {object} [args.defaults]   valores iniciales (p. ej. colección actual)
 * @param {Array}  args.collections
 * @param {(collectionId: string) => Array} args.getCategories
 * @param {(url: string, excludeId: string) => ({resource, inTrash, collection}|null)} args.findDuplicate
 * @param {(url: string) => Promise<{title, description, image}>} [args.fetchMeta] omitir si no hay conexión
 * @param {(duplicate: object) => void} args.onOpenDuplicate
 * @param {(data: object) => Promise} args.onSubmit
 */
export function openResourceForm({ resource, defaults = {}, collections, getCategories, findDuplicate, fetchMeta, onOpenDuplicate, onSubmit }) {
  const isEdit = Boolean(resource);
  const v = { title: '', url: '', description: '', type: 'other', tags: '', favorite: false, collectionId: '', categoryId: '', image: '', ...defaults, ...resource };

  modal.open({
    title: isEdit ? 'Editar recurso' : 'Nuevo recurso',
    content: html`
      <form class="form" novalidate>
        <div class="modal__body form">
          <div class="field">
            <label class="field__label" for="f-url">URL</label>
            <div class="input-group">
              <input class="input" id="f-url" name="url" type="url" inputmode="url" value="${v.url}" placeholder="https://…" required autofocus />
              ${fetchMeta &&
              html`<button class="icon-btn input-group__action" type="button" data-fetch-meta aria-label="Obtener título, descripción e imagen de la página" title="Obtener datos de la página">${icon('sparkles', 'sm')}</button>`}
            </div>
            <p class="field__error" data-error-for="url"></p>
          </div>
          <div data-duplicate></div>
          <div class="link-preview" data-preview>
            <span class="link-preview__status" data-meta-status hidden></span>
            ${v.image && imagePreview(v.image)}
          </div>
          <input type="hidden" name="image" value="${v.image}" />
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
                ${option('', 'Sin colección (bandeja de entrada)', v.collectionId)}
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
      const { url, title, description, type, collectionId, categoryId, image } = form.elements;
      const submit = form.querySelector('[type="submit"]');
      const submitLabel = submit.textContent;
      const duplicateBox = form.querySelector('[data-duplicate]');
      const preview = form.querySelector('[data-preview]');
      const status = form.querySelector('[data-meta-status]');
      let typeTouched = isEdit;
      let lastUrl = normalizeUrl(v.url);
      let duplicate = null;
      let duplicateAcknowledged = false;
      let metaRequest = 0;

      type.addEventListener('change', () => (typeTouched = true));
      // Un campo rellenado automáticamente se puede sobrescribir hasta que el usuario lo edite.
      [title, description].forEach((el) => el.addEventListener('input', () => delete el.dataset.auto));
      const fillAuto = (el, value) => {
        if (value && (!el.value || el.dataset.auto)) {
          el.value = value;
          el.dataset.auto = 'true';
        }
      };

      const setImage = (src) => {
        image.value = src || '';
        preview.querySelector('.link-preview__image')?.remove();
        if (src) preview.insertAdjacentHTML('beforeend', String(imagePreview(src)));
      };
      preview.addEventListener('click', (event) => {
        if (event.target.closest('[data-image-remove]')) setImage('');
      });

      const showDuplicate = (strong = false) => {
        duplicateBox.innerHTML = duplicate ? String(duplicateNotice(duplicate, strong)) : '';
        submit.textContent = strong ? 'Guardar de todos modos' : submitLabel;
      };
      duplicateBox.addEventListener('click', (event) => {
        if (event.target.closest('[data-duplicate-open]') && duplicate) onOpenDuplicate(duplicate);
      });

      async function loadMeta(force = false) {
        if (!fetchMeta || !isValidUrl(url.value)) return;
        if (!force && title.value && !title.dataset.auto && (image.value || isEdit)) return;
        const request = ++metaRequest;
        status.hidden = false;
        status.innerHTML = String(html`<span class="spinner"></span> Obteniendo información de la página…`);
        try {
          const meta = await fetchMeta(url.value);
          if (request !== metaRequest) return;
          if (force) {
            title.dataset.auto = 'true';
            if (meta.description) description.dataset.auto = 'true';
          }
          fillAuto(title, meta.title);
          fillAuto(description, meta.description);
          if (meta.image && (force || !image.value)) setImage(meta.image);
          status.hidden = true;
        } catch {
          if (request !== metaRequest) return;
          status.textContent = 'No se pudo leer la página; completa los datos a mano.';
        }
      }

      // Sugerencias automáticas cada vez que cambia la URL.
      function onUrlChange() {
        url.value = normalizeUrl(url.value);
        if (url.value === lastUrl) return;
        lastUrl = url.value;
        duplicateAcknowledged = false;
        duplicate = isValidUrl(url.value) ? findDuplicate(url.value, resource?.id || '') : null;
        showDuplicate();
        const detected = detectTypeFromUrl(url.value);
        if (!typeTouched && detected) type.value = detected;
        if (!title.value) fillAuto(title, getDomain(url.value));
        loadMeta();
      }
      url.addEventListener('change', onUrlChange);
      url.addEventListener('paste', () => setTimeout(onUrlChange));
      form.querySelector('[data-fetch-meta]')?.addEventListener('click', () => {
        onUrlChange();
        loadMeta(true);
      });

      // Las categorías dependen de la colección elegida.
      collectionId.addEventListener('change', () => {
        const categories = collectionId.value ? getCategories(collectionId.value) : [];
        categoryId.innerHTML = String(html`${categoryOptions(categories, '')}`);
        categoryId.disabled = !collectionId.value;
      });

      // Llegó desde "Compartir con": rellena lo que falte de la página.
      if (!isEdit && v.url) {
        lastUrl = '';
        if (title.value) title.dataset.auto = 'true';
        onUrlChange();
      }

      bindForm(form, {
        transform: (data) => ({
          ...data,
          url: normalizeUrl(data.url),
          categoryId: data.categoryId || '',
          ...(isEdit && { id: resource.id }),
        }),
        validate: (data) => {
          const errors = validateResource(data);
          if (Object.keys(errors).length) return errors;
          // Primer intento con un duplicado: se avisa; el segundo guarda igualmente.
          duplicate = findDuplicate(data.url, resource?.id || '');
          if (duplicate && !duplicateAcknowledged) {
            duplicateAcknowledged = true;
            showDuplicate(true);
            return { duplicate: 'duplicate' };
          }
          return {};
        },
        onSubmit,
      });
    },
  });
}
