/**
 * Papelera: lo eliminado se conserva 7 días y luego se borra solo.
 * Se puede restaurar, eliminar definitivamente o vaciar todo.
 */
import { html } from '../utils/dom.js';
import { icon } from '../components/icons.js';
import { pageHeader, emptyState, favicon } from '../components/ui.js';
import { getTrashEntries, daysLeftInTrash, TRASH_DAYS } from '../core/selectors.js';
import { toneVar } from '../constants/collection-colors.js';
import { getDomain, formatRelative, plural } from '../utils/format.js';
import { paginate, pagination } from '../components/pagination.js';

const KIND_LABEL = { collection: 'Colección', category: 'Categoría', resource: 'Recurso' };

function entryVisual(entry) {
  if (entry.kind === 'resource') return favicon(entry.item.url, entry.item.title);
  if (entry.kind === 'collection') {
    return html`<span class="favicon" style="--tone: ${toneVar(entry.item.color)}" aria-hidden="true"><span class="dot"></span></span>`;
  }
  return html`<span class="favicon" aria-hidden="true">${icon('tag', 'sm')}</span>`;
}

function entryDetail(entry) {
  const { kind, item } = entry;
  if (kind === 'resource') return [getDomain(item.url), entry.parent && `en ${entry.parent.name}`].filter(Boolean).join(' · ');
  if (kind === 'category') return entry.parent ? `en ${entry.parent.name}` : '';
  return [
    entry.categories && plural(entry.categories, 'categoría', 'categorías'),
    entry.resources ? `incluye ${plural(entry.resources, 'recurso', 'recursos')}` : 'sus recursos se conservaron',
  ]
    .filter(Boolean)
    .join(' · ');
}

function trashRow(entry) {
  const { kind, item } = entry;
  const name = item.title || item.name;
  const days = daysLeftInTrash(item.deletedAt);
  return html`
    <article class="resource-row">
      ${entryVisual(entry)}
      <div class="resource-row__main">
        <span class="resource-row__title">${name}</span>
        <span class="resource-row__domain">${entryDetail(entry)}</span>
      </div>
      <div class="resource-row__meta">
        <span class="badge">${KIND_LABEL[kind]}</span>
        <span class="text-sm text-muted" title="Eliminado ${formatRelative(item.deletedAt)}">
          ${days <= 1 ? 'Se borra hoy' : `Se borra en ${days} días`}
        </span>
      </div>
      <div class="resource-row__actions resource-row__actions--visible">
        <button class="btn btn--sm" type="button" data-action="trash:restore" data-kind="${kind}" data-id="${item.id}">${icon('restore', 'sm')} Restaurar</button>
        <button class="icon-btn icon-btn--danger" type="button" data-action="trash:purge" data-kind="${kind}" data-id="${item.id}" aria-label="Eliminar definitivamente ${name}" title="Eliminar definitivamente">${icon('trash', 'sm')}</button>
      </div>
    </article>
  `;
}

export function renderTrash(state, route) {
  const entries = getTrashEntries(state);
  const pageInfo = paginate(entries, route.query.page);
  return html`
    ${pageHeader({
      title: 'Papelera',
      subtitle: entries.length ? plural(entries.length, 'elemento', 'elementos') : `Lo que elimines se guarda aquí ${TRASH_DAYS} días`,
      actions: entries.length > 0 && html`<button class="btn btn--danger" type="button" data-action="trash:empty">${icon('trash', 'sm')} Vaciar papelera</button>`,
    })}
    ${entries.length
      ? html`
          <p class="banner mb-5">${icon('clock', 'sm')}<span>Los elementos se eliminan definitivamente a los ${TRASH_DAYS} días. Restaurar una colección devuelve también sus categorías y los recursos que se eliminaron con ella.</span></p>
          <div class="resource-list">${pageInfo.items.map(trashRow)}</div>
          ${pagination(pageInfo, { path: '/trash', query: route.query })}
        `
      : emptyState({ iconName: 'trash', title: 'La papelera está vacía', text: `Los recursos, categorías y colecciones que elimines se podrán recuperar durante ${TRASH_DAYS} días.` })}
  `;
}
