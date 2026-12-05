import { html, render, $, $$ } from '../utils/dom.js';
import { toneVar } from '../constants/collection-colors.js';
import { getCollectionStats, sortCollections } from '../core/selectors.js';

const sidebar = document.getElementById('sidebar');
const collectionsList = document.getElementById('sidebar-collections');

const ROUTE_TO_NAV = { dashboard: 'dashboard', resources: 'resources', favorites: 'favorites', collections: 'collections' };

export function renderSidebar(state, route) {
  const stats = getCollectionStats(state);
  const activeCollection = route?.name === 'collection' ? route.params.id : null;

  render(
    collectionsList,
    state.collections.length
      ? html`${sortCollections(state.collections).map(
          (c) => html`
            <a class="nav-link" href="#/collections/${c.id}" style="--tone: ${toneVar(c.color)}" ${activeCollection === c.id ? html`aria-current="page"` : ''}>
              <span class="dot"></span>
              <span class="nav-link__label">${c.name}</span>
              <span class="nav-link__count">${stats.resources.get(c.id) || 0}</span>
            </a>
          `
        )}`
      : html`<p class="text-sm text-muted" style="padding: 0 var(--space-3)">Sin colecciones</p>`
  );

  $('[data-count="resources"]', sidebar).textContent = state.resources.length || '';
  $('[data-count="favorites"]', sidebar).textContent = state.resources.filter((r) => r.favorite).length || '';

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
