/**
 * Vista reutilizable de listado con filtros (tipo, tag, orden + búsqueda global).
 * La usan "Recursos" y "Favoritos".
 */
import { html, raw } from '../utils/dom.js';
import { icon } from '../components/icons.js';
import { pageHeader, emptyState, resourceGrid, chip } from '../components/ui.js';
import { countByType, queryResources, getFavorites, SORT_OPTIONS } from '../core/selectors.js';
import { getType } from '../constants/resource-types.js';
import { plural } from '../utils/format.js';

export const sortSelect = (current) => html`
  <label class="sr-only" for="sort-select">Ordenar</label>
  <select class="select select--sm" id="sort-select" data-action="filter:sort" style="width: auto">
    ${SORT_OPTIONS.map((o) => html`<option value="${o.id}" ${raw(o.id === current ? 'selected' : '')}>${o.label}</option>`)}
  </select>
`;

function toolbar(base, { type, sort, tag }) {
  const types = countByType(base);
  return html`
    <div class="toolbar">
      <div class="chips toolbar__chips" role="group" aria-label="Filtrar por tipo">
        ${chip({ label: 'Todos', pressed: type === 'all', action: 'filter:type', value: 'all', count: base.length })}
        ${types.map((t) => chip({ label: t.label, pressed: type === t.type, action: 'filter:type', value: t.type, count: t.count }))}
      </div>
      <div class="toolbar__end">
        ${tag && html`<button class="chip" type="button" aria-pressed="true" data-action="filter:tag" data-value="" aria-label="Quitar filtro de tag">#${tag} ${icon('x', 'sm')}</button>`}
        ${sortSelect(sort)}
      </div>
    </div>
  `;
}

function renderList(state, route, { title, subtitle, base, empty }) {
  const tag = route.query.tag || '';
  const type = route.query.type || 'all';
  const filters = { query: state.query, type, sort: state.filters.sort, tag };
  const results = queryResources(base, filters);
  const collectionsById = new Map(state.collections.map((c) => [c.id, c]));
  const filtered = state.query || type !== 'all' || tag;

  let content;
  if (!base.length) content = empty;
  else if (!results.length)
    content = emptyState({
      iconName: 'search',
      title: 'Sin resultados',
      text: filtered ? 'Prueba con otros términos o quita los filtros.' : '',
      action: html`<button class="btn" data-action="filter:clear">Limpiar filtros</button>`,
    });
  else content = resourceGrid(results, collectionsById);

  return html`
    ${pageHeader({
      title,
      subtitle: filtered ? `${plural(results.length, 'resultado', 'resultados')} · ${type !== 'all' ? getType(type).label : 'todos los tipos'}` : subtitle,
    })}
    ${base.length > 0 && toolbar(base, filters)}
    ${content}
  `;
}

export const renderResources = (state, route) =>
  renderList(state, route, {
    title: 'Recursos',
    subtitle: plural(state.resources.length, 'recurso guardado', 'recursos guardados'),
    base: state.resources,
    empty: emptyState({
      iconName: 'link',
      title: 'Aún no hay recursos',
      text: 'Guarda videos, artículos, documentación, herramientas… todo en un solo lugar.',
      action: html`<button class="btn btn--primary" data-action="resource:create">${icon('plus', 'sm')} Nuevo recurso</button>`,
    }),
  });

export const renderFavorites = (state, route) => {
  const favorites = getFavorites(state);
  return renderList(state, route, {
    title: 'Favoritos',
    subtitle: plural(favorites.length, 'recurso destacado', 'recursos destacados'),
    base: favorites,
    empty: emptyState({
      iconName: 'star',
      title: 'Sin favoritos todavía',
      text: 'Pulsa la estrella de cualquier recurso para guardarlo aquí.',
    }),
  });
};
