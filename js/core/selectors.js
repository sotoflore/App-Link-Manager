/**
 * Selectores puros: derivan datos del estado sin efectos secundarios.
 */
import { normalize } from '../utils/format.js';
import { getType } from '../constants/resource-types.js';

const DAY_MS = 24 * 60 * 60 * 1000;
export const TRASH_DAYS = 7;
export const FORGOTTEN_DAYS = 90;

const byDateDesc = (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '');
const SORTERS = {
  recent: byDateDesc,
  oldest: (a, b) => -byDateDesc(a, b),
  title: (a, b) => a.title.localeCompare(b.title, 'es', { sensitivity: 'base' }),
  updated: (a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''),
  popular: (a, b) => (b.visits || 0) - (a.visits || 0) || byDateDesc(a, b),
  visited: (a, b) => (b.lastVisitedAt || '').localeCompare(a.lastVisitedAt || '') || byDateDesc(a, b),
};

export const SORT_OPTIONS = [
  { id: 'recent', label: 'Más recientes' },
  { id: 'oldest', label: 'Más antiguos' },
  { id: 'updated', label: 'Actualizados' },
  { id: 'popular', label: 'Más visitados' },
  { id: 'visited', label: 'Abiertos recientemente' },
  { id: 'title', label: 'Título (A-Z)' },
];

export const findById = (list, id) => list.find((item) => item.id === id) || null;

const byOrderThenName = (a, b) =>
  (a.order || 0) - (b.order || 0) || (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' });

export const getCategoriesOf = (state, collectionId) =>
  state.categories.filter((c) => c.collectionId === collectionId).sort(byOrderThenName);

export const getResourcesOf = (state, collectionId) =>
  state.resources.filter((r) => r.collectionId === collectionId);

export const getFavorites = (state) => state.resources.filter((r) => r.favorite);

/**
 * Bandeja de entrada: recursos sin colección (o cuya colección ya no existe)
 * y recursos sin categoría dentro de una colección que sí tiene categorías.
 */
export function getInbox(state) {
  const collectionIds = new Set(state.collections.map((c) => c.id));
  const categoryIds = new Set(state.categories.map((c) => c.id));
  const withCategories = new Set(state.categories.map((c) => c.collectionId));
  return state.resources.filter(
    (r) =>
      !collectionIds.has(r.collectionId) ||
      (withCategories.has(r.collectionId) && !categoryIds.has(r.categoryId))
  );
}

export const getBroken = (state) => state.resources.filter((r) => r.linkStatus === 'broken');

export const getMostVisited = (state, limit = 5) =>
  state.resources
    .filter((r) => r.visits > 0)
    .sort(SORTERS.popular)
    .slice(0, limit);

/** Guardados hace meses y sin abrir desde entonces (o nunca). */
export function getForgotten(state, limit = 5) {
  const cutoff = new Date(Date.now() - FORGOTTEN_DAYS * DAY_MS).toISOString();
  const lastActivity = (r) => r.lastVisitedAt || r.createdAt || '';
  return state.resources
    .filter((r) => r.createdAt < cutoff && lastActivity(r) < cutoff)
    .sort((a, b) => lastActivity(a).localeCompare(lastActivity(b)))
    .slice(0, limit);
}

/** Días que le quedan a un elemento en la papelera antes de borrarse solo. */
export const daysLeftInTrash = (deletedAt) =>
  Math.max(0, Math.ceil((new Date(deletedAt).getTime() + TRASH_DAYS * DAY_MS - Date.now()) / DAY_MS));

/**
 * Entradas de la papelera, de la más reciente a la más antigua. Lo que se
 * eliminó junto con una colección se muestra dentro de ella, no por separado.
 */
export function getTrashEntries(state) {
  const { trash } = state;
  const collectionStamp = new Map(trash.collections.map((c) => [c.id, c.deletedAt]));
  const wentWithCollection = (e) => collectionStamp.get(e.collectionId) === e.deletedAt;
  const collectionsById = new Map([...state.collections, ...trash.collections].map((c) => [c.id, c]));

  const entries = [
    ...trash.collections.map((item) => ({
      kind: 'collection',
      item,
      resources: trash.resources.filter((r) => r.collectionId === item.id && r.deletedAt === item.deletedAt).length,
      categories: trash.categories.filter((c) => c.collectionId === item.id && c.deletedAt === item.deletedAt).length,
    })),
    ...trash.categories.filter((c) => !wentWithCollection(c)).map((item) => ({ kind: 'category', item, parent: collectionsById.get(item.collectionId) })),
    ...trash.resources.filter((r) => !wentWithCollection(r)).map((item) => ({ kind: 'resource', item, parent: collectionsById.get(item.collectionId) })),
  ];
  return entries.sort((a, b) => b.item.deletedAt.localeCompare(a.item.deletedAt));
}

export function matchesQuery(resource, query) {
  if (!query) return true;
  const haystack = normalize(
    [resource.title, resource.url, resource.description, resource.tags, getType(resource.type).label].join(' ')
  );
  return normalize(query)
    .split(/\s+/)
    .every((term) => haystack.includes(term));
}

/** Filtra y ordena una lista de recursos según criterios combinables. */
export function queryResources(resources, { query = '', type = 'all', sort = 'recent', tag = '' } = {}) {
  const result = resources.filter(
    (r) =>
      (type === 'all' || r.type === type) &&
      (!tag || r.tags.split(',').includes(tag)) &&
      matchesQuery(r, query)
  );
  return result.sort(SORTERS[sort] || SORTERS.recent);
}

/** Conteo por tipo, ordenado de mayor a menor. */
export function countByType(resources) {
  const counts = new Map();
  resources.forEach((r) => counts.set(r.type, (counts.get(r.type) || 0) + 1));
  return [...counts.entries()]
    .map(([type, count]) => ({ type, label: getType(type).label, count }))
    .sort((a, b) => b.count - a.count);
}

export function getCollectionStats(state) {
  const counts = new Map();
  state.resources.forEach((r) => {
    if (r.collectionId) counts.set(r.collectionId, (counts.get(r.collectionId) || 0) + 1);
  });
  const categoryCounts = new Map();
  state.categories.forEach((c) => categoryCounts.set(c.collectionId, (categoryCounts.get(c.collectionId) || 0) + 1));
  return { resources: counts, categories: categoryCounts };
}

/** Orden manual (arrastrar y soltar); a igualdad, alfabético. */
export const sortCollections = (collections) => [...collections].sort(byOrderThenName);
