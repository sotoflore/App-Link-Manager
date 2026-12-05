import { html } from '../utils/dom.js';
import { icon } from '../components/icons.js';
import { pageHeader, emptyState, collectionCard } from '../components/ui.js';
import { getCollectionStats, sortCollections } from '../core/selectors.js';
import { normalize, plural } from '../utils/format.js';

export function renderCollections(state) {
  const stats = getCollectionStats(state);
  const q = normalize(state.query);
  const collections = sortCollections(state.collections).filter(
    (c) => !q || normalize(`${c.name} ${c.description}`).includes(q)
  );

  const header = pageHeader({
    title: 'Colecciones',
    subtitle: plural(state.collections.length, 'colección', 'colecciones'),
    actions: html`<button class="btn btn--primary" data-action="collection:create">${icon('plus', 'sm')} Nueva colección</button>`,
  });

  if (!state.collections.length) {
    return html`${header}${emptyState({
      iconName: 'folder',
      title: 'Crea tu primera colección',
      text: 'Las colecciones agrupan recursos por tema y dentro puedes organizarlos en categorías.',
      action: html`<button class="btn btn--primary" data-action="collection:create">${icon('plus', 'sm')} Nueva colección</button>`,
    })}`;
  }

  return html`
    ${header}
    ${collections.length
      ? html`<div class="grid">
          ${collections.map((c) =>
            collectionCard(c, { resources: stats.resources.get(c.id) || 0, categories: stats.categories.get(c.id) || 0 })
          )}
        </div>`
      : emptyState({ iconName: 'search', title: 'Ninguna colección coincide con la búsqueda' })}
  `;
}
