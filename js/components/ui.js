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

/** Favicon del sitio. Con `handle`, además sirve de asa para arrastrar el recurso. */
export const favicon = (url, title, { handle = false } = {}) => {
  const src = faviconUrl(url);
  const letter = (title || getDomain(url) || '?').charAt(0);
  // Si la imagen falla, se muestra la inicial (data-fallback se maneja globalmente).
  const content = src ? html`<img src="${src}" alt="" loading="lazy" decoding="async" data-fallback="${letter}" />` : letter;
  if (!handle) return html`<span class="favicon" aria-hidden="true">${content}</span>`;
  return html`<span class="favicon favicon--handle" data-drag-handle title="Arrastra para mover a otra colección o categoría">${content}<span class="favicon__grip">${icon('grip', 'sm')}</span></span>`;
};

/** Enlace al recurso: cuenta la visita al abrirlo (data-visit). */
const resourceLink = (resource, className) =>
  html`<a class="${className}" href="${safeUrl(resource.url)}" target="_blank" rel="noopener noreferrer" data-visit="${resource.id}">${resource.title}</a>`;

export const brokenBadge = (resource) =>
  resource.linkStatus === 'broken' &&
  html`<a class="badge badge--danger" href="#/broken" title="${resource.linkError || 'Error'} · comprobado ${formatRelative(resource.linkCheckedAt)}">${icon('linkOff', 'sm')} Link roto</a>`;

const visitsInfo = (resource) =>
  resource.visits > 0 &&
  html`<span class="resource-stat" title="Abierto ${plural(resource.visits, 'vez', 'veces')} · última vez ${formatRelative(resource.lastVisitedAt)}">${icon('eye', 'sm')} ${resource.visits}</span>`;

const collectionBadge = (collection) =>
  collection &&
  html`<a class="badge" href="#/collections/${collection.id}" style="--tone: ${toneVar(collection.color)}"><span class="dot"></span>${collection.name}</a>`;

function resourceActions(resource, { showMove = false } = {}) {
  return html`
    <button class="icon-btn ${resource.favorite ? 'is-active' : ''}" type="button" data-action="resource:favorite" data-id="${resource.id}"
      aria-pressed="${resource.favorite}" aria-label="${resource.favorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}">${icon('star', 'sm')}</button>
    ${showMove && html`<button class="icon-btn" type="button" data-action="resource:move" data-id="${resource.id}" aria-label="Organizar" title="Organizar">${icon('move', 'sm')}</button>`}
    <button class="icon-btn" type="button" data-action="resource:edit" data-id="${resource.id}" aria-label="Editar">${icon('edit', 'sm')}</button>
    <button class="icon-btn icon-btn--danger" type="button" data-action="resource:delete" data-id="${resource.id}" aria-label="Enviar a la papelera">${icon('trash', 'sm')}</button>
  `;
}

export function resourceCard(resource, { collection = null, showMove = false } = {}) {
  const tags = parseTags(resource.tags).slice(0, 3);
  return html`
    <article class="card card--interactive resource-card ${resource.image ? 'resource-card--media' : ''}" data-id="${resource.id}" data-drag="resource">
      ${resource.image &&
      html`<div class="resource-card__media"><img src="${safeUrl(resource.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-hide-on-error /></div>`}
      <div class="resource-card__head">
        ${favicon(resource.url, resource.title, { handle: true })}
        <div style="min-width: 0; flex: 1">
          <h3 class="resource-card__title">${resourceLink(resource, 'resource-card__link')}</h3>
          <p class="resource-card__domain">${getDomain(resource.url)}</p>
        </div>
        <div class="resource-card__actions">${resourceActions(resource, { showMove })}</div>
      </div>
      ${resource.description && html`<p class="resource-card__desc">${resource.description}</p>`}
      <div class="resource-card__meta">
        ${brokenBadge(resource)}
        ${typeBadge(resource.type)}
        ${collectionBadge(collection)}
        ${tags.map((tag) => html`<a class="tag" href="#/resources?tag=${encodeURIComponent(tag)}">#${tag}</a>`)}
        ${visitsInfo(resource)}
      </div>
    </article>
  `;
}

/** Fila densa para la vista compacta. */
export function resourceRow(resource, { collection = null, showMove = false } = {}) {
  const tags = parseTags(resource.tags).slice(0, 2);
  return html`
    <article class="resource-row" data-id="${resource.id}" data-drag="resource">
      ${favicon(resource.url, resource.title, { handle: true })}
      <div class="resource-row__main">
        ${resourceLink(resource, 'resource-row__title resource-card__link')}
        <span class="resource-row__domain">${getDomain(resource.url)}</span>
      </div>
      <div class="resource-row__meta">
        ${brokenBadge(resource)}
        ${typeBadge(resource.type)}
        ${collectionBadge(collection)}
        ${tags.map((tag) => html`<a class="tag" href="#/resources?tag=${encodeURIComponent(tag)}">#${tag}</a>`)}
      </div>
      <span class="resource-row__date" title="Añadido ${formatRelative(resource.createdAt)}">${visitsInfo(resource) || formatRelative(resource.createdAt)}</span>
      <div class="resource-card__actions resource-row__actions">${resourceActions(resource, { showMove })}</div>
    </article>
  `;
}

/**
 * Lista de recursos en tarjetas o en filas compactas.
 * @param {Array} resources
 * @param {{ collectionsById?: Map, mode?: 'cards'|'compact', showMove?: boolean }} [options]
 */
export const resourceGrid = (resources, { collectionsById = null, mode = 'cards', showMove = false } = {}) => {
  const options = (r) => ({ collection: collectionsById?.get(r.collectionId), showMove });
  return mode === 'compact'
    ? html`<div class="resource-list">${resources.map((r) => resourceRow(r, options(r)))}</div>`
    : html`<div class="grid">${resources.map((r) => resourceCard(r, options(r)))}</div>`;
};

/** Botones para alternar entre tarjetas y lista compacta. */
export const viewToggle = (mode) => html`
  <div class="segmented" role="group" aria-label="Vista">
    <button class="segmented__btn" type="button" data-action="view:mode" data-value="cards" aria-pressed="${mode !== 'compact'}" aria-label="Vista de tarjetas" title="Tarjetas">${icon('grid', 'sm')}</button>
    <button class="segmented__btn" type="button" data-action="view:mode" data-value="compact" aria-pressed="${mode === 'compact'}" aria-label="Vista de lista compacta" title="Lista compacta">${icon('list', 'sm')}</button>
  </div>
`;

export const resourceListItem = (resource, meta = null) => html`
  <div class="list-item">
    ${favicon(resource.url, resource.title)}
    <div class="list-item__body">
      ${resourceLink(resource, 'list-item__title resource-card__link')}
      <p class="list-item__meta">${meta || html`${getType(resource.type).label} · ${formatRelative(resource.createdAt)}`}</p>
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
