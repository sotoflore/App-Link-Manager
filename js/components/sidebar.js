import { html, render, $, $$ } from '../utils/dom.js';
import { icon } from './icons.js';
import { toneVar } from '../constants/collection-colors.js';
import { getCollectionStats, sortCollections, getInbox, getBroken, getTrashEntries } from '../core/selectors.js';

const sidebar = document.getElementById('sidebar');
const collectionsList = document.getElementById('sidebar-collections');

const ROUTE_TO_NAV = {
  dashboard: 'dashboard',
  resources: 'resources',
  favorites: 'favorites',
  inbox: 'inbox',
  collections: 'collections',
  broken: 'broken',
  trash: 'trash',
};

/**
 * Cada colección se puede arrastrar (desde el asa) para reordenarla y
 * acepta recursos soltados encima para moverlos a ella.
 */
const collectionLink = (c, count, active) => html`
  <a class="nav-link nav-link--collection" href="#/collections/${c.id}" style="--tone: ${toneVar(c.color)}"
    data-drag="collection" data-id="${c.id}" data-drop="resource" data-collection="${c.id}" data-category="" data-keep-category
    ${active ? html`aria-current="page"` : ''}>
    <span class="nav-link__grip" data-drag-handle title="Arrastra para reordenar">${icon('grip', 'sm')}</span>
    <span class="dot"></span>
    <span class="nav-link__label">${c.name}</span>
    <span class="nav-link__count">${count}</span>
  </a>
`;

const setCount = (name, value) => {
  const el = $(`[data-count="${name}"]`, sidebar);
  if (el) el.textContent = value || '';
};

export function renderSidebar(state, route) {
  const stats = getCollectionStats(state);
  const activeCollection = route?.name === 'collection' ? route.params.id : null;

  render(
    collectionsList,
    state.collections.length
      ? html`<div class="stack" style="gap: var(--space-1)" data-sort-container="collection">
          ${sortCollections(state.collections).map((c) => collectionLink(c, stats.resources.get(c.id) || 0, activeCollection === c.id))}
        </div>`
      : html`<p class="text-sm text-muted" style="padding: 0 var(--space-3)">Sin colecciones</p>`
  );

  setCount('resources', state.resources.length);
  setCount('favorites', state.resources.filter((r) => r.favorite).length);
  setCount('inbox', getInbox(state).length);
  setCount('broken', getBroken(state).length);
  setCount('trash', getTrashEntries(state).length);
  $('[data-route="broken"]', sidebar).hidden = !getBroken(state).length && route?.name !== 'broken';

  const active = ROUTE_TO_NAV[route?.name];
  $$('[data-route]', sidebar).forEach((link) => {
    if (link.dataset.route === active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

export const sidebarControl = {
  open() {
    sidebar.classList.add('is-open');
  },
  close() {
    sidebar.classList.remove('is-open');
  },
};
