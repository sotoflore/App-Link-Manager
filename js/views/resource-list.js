/**
 * Vista reutilizable de listado con filtros (tipo, tag, orden + búsqueda global).
 * La usan "Recursos", "Favoritos", "Bandeja de entrada" y "Links rotos".
 */
import { html, raw } from '../utils/dom.js';
import { icon } from '../components/icons.js';
import { pageHeader, emptyState, resourceGrid, chip, viewToggle, favicon } from '../components/ui.js';
import { countByType, queryResources, getFavorites, getInbox, getBroken, SORT_OPTIONS } from '../core/selectors.js';
import { getType } from '../constants/resource-types.js';
import { paginate, pagination } from '../components/pagination.js';
import { plural, formatRelative, getDomain, safeUrl } from '../utils/format.js';

export const sortSelect = (current) => html`
  <label class="sr-only" for="sort-select">Ordenar</label>
  <select class="select select--sm" id="sort-select" data-action="filter:sort" style="width: auto">
    ${SORT_OPTIONS.map((o) => html`<option value="${o.id}" ${raw(o.id === current ? 'selected' : '')}>${o.label}</option>`)}
  </select>
`;

function toolbar(base, { type, sort, tag }, viewMode) {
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
        ${viewToggle(viewMode)}
      </div>
    </div>
  `;
}

function renderList(state, route, { path, title, subtitle, base, empty, intro = '', actions = '', showMove = false, renderItems = null }) {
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
  else {
    const pageInfo = paginate(results, route.query.page);
    const items = renderItems ? renderItems(pageInfo.items) : resourceGrid(pageInfo.items, { collectionsById, mode: state.viewMode, showMove });
    content = html`${items}${pagination(pageInfo, { path, query: route.query })}`;
  }

  return html`
    ${pageHeader({
      title,
      subtitle: filtered ? `${plural(results.length, 'resultado', 'resultados')} · ${type !== 'all' ? getType(type).label : 'todos los tipos'}` : subtitle,
      actions,
    })}
    ${base.length > 0 && intro}
    ${base.length > 0 && toolbar(base, filters, state.viewMode)}
    ${content}
  `;
}

export const renderResources = (state, route) =>
  renderList(state, route, {
    path: '/resources',
    title: 'Recursos',
    subtitle: plural(state.resources.length, 'recurso guardado', 'recursos guardados'),
    base: state.resources,
    empty: emptyState({
      iconName: 'link',
      title: 'Aún no hay recursos',
      text: 'Guarda videos, artículos, documentación, herramientas… todo en un solo lugar.',
      action: html`<div class="flex">
        <button class="btn btn--primary" data-action="resource:create">${icon('plus', 'sm')} Nuevo recurso</button>
        <button class="btn" data-action="data:open">${icon('upload', 'sm')} Importar marcadores</button>
      </div>`,
    }),
  });

export const renderFavorites = (state, route) => {
  const favorites = getFavorites(state);
  return renderList(state, route, {
    path: '/favorites',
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

export const renderInbox = (state, route) => {
  const inbox = getInbox(state);
  return renderList(state, route, {
    path: '/inbox',
    title: 'Bandeja de entrada',
    subtitle: plural(inbox.length, 'recurso sin organizar', 'recursos sin organizar'),
    base: inbox,
    showMove: true,
    intro: html`<p class="banner mb-5">${icon('inbox', 'sm')}<span>Aquí llega lo que guardas sin colección o sin categoría. Usa el botón <strong>Organizar</strong> de cada recurso o arrástralo desde su icono a una colección del menú.</span></p>`,
    empty: emptyState({
      iconName: 'check',
      title: '¡Todo organizado!',
      text: 'Los recursos que guardes sin colección (por ejemplo con "Compartir con" desde el móvil) aparecerán aquí.',
    }),
  });
};

function brokenRow(resource) {
  return html`
    <article class="resource-row resource-row--broken" data-id="${resource.id}" data-drag="resource">
      ${favicon(resource.url, resource.title, { handle: true })}
      <div class="resource-row__main">
        <a class="resource-row__title resource-card__link" href="${safeUrl(resource.url)}" target="_blank" rel="noopener noreferrer" data-visit="${resource.id}">${resource.title}</a>
        <span class="resource-row__domain">${getDomain(resource.url)}</span>
      </div>
      <div class="resource-row__meta">
        <span class="badge badge--danger">${icon('linkOff', 'sm')} ${resource.linkError || 'Error'}</span>
        <span class="text-sm text-muted">Comprobado ${formatRelative(resource.linkCheckedAt)}</span>
      </div>
      <div class="resource-row__actions resource-row__actions--visible">
        <button class="btn btn--sm" type="button" data-action="link:check" data-id="${resource.id}">${icon('refresh', 'sm')} Comprobar</button>
        <button class="btn btn--sm btn--ghost" type="button" data-action="link:dismiss" data-id="${resource.id}" title="Marcar como funcional">Funciona</button>
        <button class="icon-btn" type="button" data-action="resource:edit" data-id="${resource.id}" aria-label="Editar">${icon('edit', 'sm')}</button>
        <button class="icon-btn icon-btn--danger" type="button" data-action="resource:delete" data-id="${resource.id}" aria-label="Enviar a la papelera">${icon('trash', 'sm')}</button>
      </div>
    </article>
  `;
}

export const renderBroken = (state, route) => {
  const broken = getBroken(state);
  return renderList(state, route, {
    path: '/broken',
    title: 'Links rotos',
    subtitle: broken.length ? plural(broken.length, 'link no responde', 'links no responden') : 'Todos tus links responden',
    base: broken,
    intro: html`<p class="banner mb-5">${icon('clock', 'sm')}<span>Cada link se comprueba automáticamente una vez por semana. Los que dan error 404, 410, 5xx o no responden aparecen aquí.</span></p>`,
    renderItems: (list) => html`<div class="resource-list">${list.map(brokenRow)}</div>`,
    empty: emptyState({
      iconName: 'check',
      title: 'Sin links rotos',
      text: 'Cada semana se revisan tus links. Si alguno deja de funcionar, aparecerá aquí.',
    }),
  });
};
