/**
 * Componentes de presentación puros: reciben datos y devuelven HTML seguro.
 */
import { html } from '../utils/dom.js';
import { icon } from './icons.js';
import { getType } from '../constants/resource-types.js';
import { toneVar } from '../constants/collection-colors.js';
import { getDomain, faviconUrl, safeUrl, formatRelative, plural, parseTags } from '../utils/format.js';

export const pageHeader = ({ title, subtitle = '', actions = '' }) => html`
  <header class="page-header">
    <div>
      <h1 class="page-header__title">${title}</h1>
      ${subtitle && html`<p class="page-header__subtitle">${subtitle}</p>`}
    </div>
    ${actions && html`<div class="page-header__actions">${actions}</div>`}
  </header>
`;

export const emptyState = ({ iconName = 'inbox', title, text = '', action = '', compact = false }) => html`
  <div class="empty ${compact ? 'empty--compact' : ''}">
    <div class="empty__icon">${icon(iconName)}</div>
    <h3 class="empty__title">${title}</h3>
    ${text && html`<p class="empty__text">${text}</p>`}
    ${action}
  </div>
`;

export const typeBadge = (typeId) => {
  const type = getType(typeId);
  return html`<span class="badge badge--${type.group}">${type.label}</span>`;
};

export const favicon = (url, title) => {
  const src = faviconUrl(url);
  const letter = (title || getDomain(url) || '?').charAt(0);
  // Si la imagen falla, se muestra la inicial (data-fallback se maneja globalmente).
  return html`<span class="favicon" aria-hidden="true">${
    src ? html`<img src="${src}" alt="" loading="lazy" decoding="async" data-fallback="${letter}" />` : letter
  }</span>`;
};

export function resourceCard(resource, { collection = null } = {}) {
  const tags = parseTags(resource.tags).slice(0, 3);
  return html`
    <article class="card card--interactive resource-card" data-id="${resource.id}">
      <div class="resource-card__head">
        ${favicon(resource.url, resource.title)}
        <div style="min-width: 0; flex: 1">
          <h3 class="resource-card__title">
            <a class="resource-card__link" href="${safeUrl(resource.url)}" target="_blank" rel="noopener noreferrer">${resource.title}</a>
          </h3>
          <p class="resource-card__domain">${getDomain(resource.url)}</p>
        </div>
        <div class="resource-card__actions">
          <button class="icon-btn ${resource.favorite ? 'is-active' : ''}" type="button" data-action="resource:favorite" data-id="${resource.id}"
            aria-pressed="${resource.favorite}" aria-label="${resource.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}">${icon('star', 'sm')}</button>
          <button class="icon-btn" type="button" data-action="resource:edit" data-id="${resource.id}" aria-label="Editar">${icon('edit', 'sm')}</button>
          <button class="icon-btn icon-btn--danger" type="button" data-action="resource:delete" data-id="${resource.id}" aria-label="Eliminar">${icon('trash', 'sm')}</button>
        </div>
      </div>
      ${resource.description && html`<p class="resource-card__desc">${resource.description}</p>`}
      <div class="resource-card__meta">
        ${typeBadge(resource.type)}
        ${collection && html`<a class="badge" href="#/collections/${collection.id}" style="--tone: ${toneVar(collection.color)}"><span class="dot"></span>${collection.name}</a>`}
        ${tags.map((tag) => html`<a class="tag" href="#/resources?tag=${encodeURIComponent(tag)}">#${tag}</a>`)}
      </div>
    </article>
  `;
}

export const resourceGrid = (resources, collectionsById = null) => html`
  <div class="grid">
    ${resources.map((r) => resourceCard(r, { collection: collectionsById?.get(r.collectionId) }))}
  </div>
`;

export const resourceListItem = (resource) => html`
  <div class="list-item">
    ${favicon(resource.url, resource.title)}
    <div class="list-item__body">
      <a class="list-item__title resource-card__link" href="${safeUrl(resource.url)}" target="_blank" rel="noopener noreferrer">${resource.title}</a>
      <p class="list-item__meta">${getType(resource.type).label} · ${formatRelative(resource.createdAt)}</p>
    </div>
  </div>
`;

export const collectionCard = (collection, { resources = 0, categories = 0 } = {}) => html`
  <article class="card card--interactive collection-card" style="--tone: ${toneVar(collection.color)}">
    <h3 class="collection-card__title">
      <a class="resource-card__link" href="#/collections/${collection.id}">${collection.name}</a>
    </h3>
    ${collection.description && html`<p class="collection-card__desc">${collection.description}</p>`}
    <div class="collection-card__meta">
      <span>${plural(resources, 'recurso', 'recursos')}</span>
      <span>${plural(categories, 'categoría', 'categorías')}</span>
    </div>
  </article>
`;

export const skeletonGrid = (count = 6) => html`
  <div class="grid">${Array.from({ length: count }, () => html`<div class="skeleton"></div>`)}</div>
`;

export const chip = ({ label, pressed, action, value, count }) => html`
  <button class="chip" type="button" aria-pressed="${pressed}" data-action="${action}" data-value="${value}">
    ${label}${count != null && html`<span class="chip__count">${count}</span>`}
  </button>
`;
