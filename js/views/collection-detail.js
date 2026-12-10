/**
 * Detalle de colección: recursos organizados por categorías.
 * La categoría activa vive en la URL (?category=id) para que sea enlazable.
 */
import { html } from '../utils/dom.js';
import { icon } from '../components/icons.js';
import { pageHeader, emptyState, resourceGrid, viewToggle } from '../components/ui.js';
import { findById, getCategoriesOf, getResourcesOf, queryResources } from '../core/selectors.js';
import { sortSelect } from './resource-list.js';
import { toneVar } from '../constants/collection-colors.js';
import { plural } from '../utils/format.js';
import { PAGE_SIZE, paginate, pagination } from '../components/pagination.js';

const UNCATEGORIZED = 'none';

function groupSection({ category, resources, collectionId, viewMode }) {
  const isReal = Boolean(category);
  const title = isReal ? category.name : 'Sin categoría';
  // En la vista "Todas" cada categoría muestra sus primeros recursos; el resto, en su pestaña (paginada).
  const shown = resources.slice(0, PAGE_SIZE);
  const moreHref = `#/collections/${collectionId}?category=${isReal ? category.id : UNCATEGORIZED}`;
  return html`
    <section class="group" aria-label="${title}" data-drop="resource" data-collection="${collectionId}" data-category="${category?.id || ''}"
      ${isReal ? html`data-drag="category" data-id="${category.id}"` : ''}>
      <header class="group__header">
        ${isReal &&
        html`<button class="icon-btn drag-handle" type="button" data-drag-handle aria-label="Reordenar ${title}: arrastra o usa las flechas arriba/abajo"
          title="Arrastra para reordenar">${icon('grip', 'sm')}</button>`}
        <h2 class="group__title">${title}</h2>
        <span class="group__count">${resources.length}</span>
        <div class="group__actions">
          <button class="icon-btn" type="button" data-action="resource:create" data-collection="${collectionId}" data-category="${category?.id || ''}" aria-label="Añadir recurso a ${title}">${icon('plus', 'sm')}</button>
          ${isReal &&
          html`
            <button class="icon-btn" type="button" data-action="category:edit" data-id="${category.id}" aria-label="Renombrar categoría">${icon('edit', 'sm')}</button>
            <button class="icon-btn icon-btn--danger" type="button" data-action="category:delete" data-id="${category.id}" aria-label="Enviar categoría a la papelera">${icon('trash', 'sm')}</button>
          `}
        </div>
      </header>
      <div class="group__body">
        ${resources.length
          ? resourceGrid(shown, { mode: viewMode })
          : html`<p class="group__empty">Sin recursos en esta categoría. Arrastra aquí un recurso para moverlo.</p>`}
        ${resources.length > shown.length &&
        html`<a class="btn btn--ghost btn--sm group__more" href="${moreHref}">Ver los ${resources.length} recursos de ${title} ${icon('arrowRight', 'sm')}</a>`}
      </div>
    </section>
  `;
}

export function renderCollectionDetail(state, route) {
  const collection = findById(state.collections, route.params.id);
  if (!collection) {
    return emptyState({
      iconName: 'folder',
      title: 'Colección no encontrada',
      text: 'Puede que se haya eliminado.',
      action: html`<a class="btn" href="#/collections">${icon('arrowLeft', 'sm')} Volver a colecciones</a>`,
    });
  }

  const categories = getCategoriesOf(state, collection.id);
  const all = getResourcesOf(state, collection.id);
  const filters = { query: state.query, sort: state.filters.sort };
  const visible = queryResources(all, filters);
  const active = route.query.category || 'all';
  const validCategoryIds = new Set(categories.map((c) => c.id));
  const byCategory = (id) => visible.filter((r) => (id === UNCATEGORIZED ? !validCategoryIds.has(r.categoryId) : r.categoryId === id));
  const countAll = (id) => all.filter((r) => (id === UNCATEGORIZED ? !validCategoryIds.has(r.categoryId) : r.categoryId === id)).length;
  const uncategorizedCount = countAll(UNCATEGORIZED);
  const base = `#/collections/${collection.id}`;

  const header = html`
    <div style="--tone: ${toneVar(collection.color)}">
      <a class="btn btn--ghost btn--sm" href="#/collections" style="margin-bottom: var(--space-3); margin-left: calc(var(--space-3) * -1)">${icon('arrowLeft', 'sm')} Colecciones</a>
      ${pageHeader({
        title: html`<span class="flex"><span class="dot" style="width: 14px; height: 14px"></span>${collection.name}</span>`,
        subtitle: [collection.description, `${plural(all.length, 'recurso', 'recursos')} · ${plural(categories.length, 'categoría', 'categorías')}`].filter(Boolean).join(' — '),
        actions: html`
          <button class="btn" data-action="category:create" data-collection="${collection.id}">${icon('tag', 'sm')} Categoría</button>
          <button class="btn" data-action="collection:edit" data-id="${collection.id}" aria-label="Editar colección">${icon('edit', 'sm')}</button>
          <button class="btn" data-action="collection:delete" data-id="${collection.id}" aria-label="Enviar colección a la papelera">${icon('trash', 'sm')}</button>
          <button class="btn btn--primary" data-action="resource:create" data-collection="${collection.id}" data-category="${validCategoryIds.has(active) ? active : ''}">${icon('plus', 'sm')} Añadir recurso</button>
        `,
      })}
    </div>
  `;

  if (!all.length && !categories.length) {
    return html`${header}${emptyState({
      iconName: 'folder',
      title: 'Colección vacía',
      text: 'Añade recursos y crea categorías (por ejemplo "Hooks", "Testing" o "Librerías") para organizarlos.',
      action: html`<div class="flex">
        <button class="btn btn--primary" data-action="resource:create" data-collection="${collection.id}">${icon('plus', 'sm')} Añadir recurso</button>
        <button class="btn" data-action="category:create" data-collection="${collection.id}">${icon('tag', 'sm')} Nueva categoría</button>
      </div>`,
    })}`;
  }

  const tabs = html`
    <div class="toolbar">
      <nav class="chips toolbar__chips" aria-label="Categorías">
        <a class="chip" href="${base}" aria-pressed="${active === 'all'}">Todas <span class="chip__count">${all.length}</span></a>
        ${categories.map(
          (c) => html`<a class="chip" href="${base}?category=${c.id}" aria-pressed="${active === c.id}"
            data-drop="resource" data-collection="${collection.id}" data-category="${c.id}">${c.name} <span class="chip__count">${countAll(c.id)}</span></a>`
        )}
        ${uncategorizedCount > 0 &&
        html`<a class="chip" href="${base}?category=${UNCATEGORIZED}" aria-pressed="${active === UNCATEGORIZED}"
          data-drop="resource" data-collection="${collection.id}" data-category="">Sin categoría <span class="chip__count">${uncategorizedCount}</span></a>`}
      </nav>
      <div class="toolbar__end">${sortSelect(state.filters.sort)}${viewToggle(state.viewMode)}</div>
    </div>
  `;

  let content;
  if (active === 'all') {
    const viewMode = state.viewMode;
    const groups = categories.map((category) =>
      groupSection({ category, resources: byCategory(category.id), collectionId: collection.id, viewMode })
    );
    const loose = byCategory(UNCATEGORIZED);
    const looseGroup = (loose.length || !categories.length) && groupSection({ category: null, resources: loose, collectionId: collection.id, viewMode });
    content = html`<div class="groups" data-sort-container="category" data-collection="${collection.id}">${groups}</div>${looseGroup}`;
  } else {
    const list = byCategory(active);
    const pageInfo = paginate(list, route.query.page);
    content = list.length
      ? html`${resourceGrid(pageInfo.items, { mode: state.viewMode })}${pagination(pageInfo, { path: `/collections/${collection.id}`, query: route.query })}`
      : emptyState({
          iconName: 'inbox',
          title: state.query ? 'Sin resultados' : 'Categoría vacía',
          compact: true,
          action: html`<button class="btn" data-action="resource:create" data-collection="${collection.id}" data-category="${active === UNCATEGORIZED ? '' : active}">${icon('plus', 'sm')} Añadir recurso</button>`,
        });
  }

  return html`${header}${tabs}${content}`;
}
