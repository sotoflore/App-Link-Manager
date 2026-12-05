import { html } from '../utils/dom.js';
import { icon } from '../components/icons.js';
import { pageHeader, emptyState, resourceListItem, resourceGrid, collectionCard } from '../components/ui.js';
import { countByType, getFavorites, getCollectionStats, queryResources, sortCollections } from '../core/selectors.js';
import { plural } from '../utils/format.js';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const stat = (label, value, iconName) => html`
  <div class="card stat">
    <span class="stat__label">${icon(iconName, 'sm')} ${label}</span>
    <span class="stat__value">${value}</span>
  </div>
`;

function typeDistribution(resources) {
  const rows = countByType(resources).slice(0, 8);
  const max = rows[0]?.count || 1;
  return html`
    <div class="bar-list" role="list">
      ${rows.map(
        (row) => html`
          <a class="bar-list__item" role="listitem" href="#/resources?type=${row.type}"
            title="${row.label}: ${plural(row.count, 'recurso', 'recursos')} — ver todos">
            <span class="bar-list__label">${row.label}</span>
            <span class="bar-list__track"><span class="bar-list__fill" style="width: ${Math.max(4, (row.count / max) * 100)}%"></span></span>
            <span class="bar-list__value">${row.count}</span>
          </a>
        `
      )}
    </div>
  `;
}

const sectionHeader = (title, href, linkLabel = 'Ver todo') => html`
  <div class="section__header">
    <h2 class="section__title">${title}</h2>
    ${href && html`<a class="btn btn--ghost btn--sm" href="${href}">${linkLabel} ${icon('arrowRight', 'sm')}</a>`}
  </div>
`;

export function renderDashboard(state) {
  const { resources, collections } = state;
  const favorites = getFavorites(state);
  const weekAgo = new Date(Date.now() - WEEK_MS).toISOString();
  const thisWeek = resources.filter((r) => r.createdAt >= weekAgo).length;
  const header = pageHeader({ title: 'Dashboard', subtitle: 'Un vistazo rápido a tu biblioteca de recursos.' });

  if (!resources.length && !collections.length) {
    return html`
      ${header}
      ${emptyState({
        iconName: 'link',
        title: 'Tu biblioteca está vacía',
        text: 'Guarda tu primer link o crea una colección para empezar a organizar tus recursos.',
        action: html`<div class="flex">
          <button class="btn btn--primary" data-action="resource:create">${icon('plus', 'sm')} Nuevo recurso</button>
          <button class="btn" data-action="collection:create">${icon('folder', 'sm')} Nueva colección</button>
        </div>`,
      })}
    `;
  }

  const collectionsById = new Map(collections.map((c) => [c.id, c]));
  const stats = getCollectionStats(state);
  const recent = queryResources(resources, { sort: 'recent' }).slice(0, 6);

  return html`
    ${header}
    <div class="grid grid--stats">
      ${stat('Recursos', resources.length, 'layers')}
      ${stat('Favoritos', favorites.length, 'star')}
      ${stat('Colecciones', collections.length, 'folder')}
      ${stat('Esta semana', thisWeek, 'clock')}
    </div>

    <div class="grid grid--two section">
      <section class="card">
        ${sectionHeader('Añadidos recientemente', '#/resources')}
        <div class="stack" style="gap: 0">${recent.map(resourceListItem)}</div>
      </section>
      <section class="card">
        ${sectionHeader('Recursos por tipo', '')}
        ${resources.length ? typeDistribution(resources) : html`<p class="text-muted text-sm">Sin datos todavía.</p>`}
      </section>
    </div>

    <section class="section">
      ${sectionHeader('Favoritos', favorites.length ? '#/favorites' : '')}
      ${favorites.length
        ? resourceGrid(queryResources(favorites).slice(0, 6), collectionsById)
        : emptyState({ iconName: 'star', title: 'Sin favoritos', text: 'Marca la estrella de un recurso para tenerlo a mano aquí.', compact: true })}
    </section>

    <section class="section">
      ${sectionHeader('Colecciones', collections.length ? '#/collections' : '')}
      ${collections.length
        ? html`<div class="grid">
            ${sortCollections(collections)
              .slice(0, 6)
              .map((c) => collectionCard(c, { resources: stats.resources.get(c.id) || 0, categories: stats.categories.get(c.id) || 0 }))}
          </div>`
        : emptyState({
            iconName: 'folder',
            title: 'Sin colecciones',
            text: 'Agrupa tus recursos por tema, por ejemplo "React" o "Diseño".',
            action: html`<button class="btn" data-action="collection:create">${icon('plus', 'sm')} Nueva colección</button>`,
            compact: true,
          })}
    </section>
  `;
}
