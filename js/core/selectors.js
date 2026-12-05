/**
 * Selectores puros: derivan datos del estado sin efectos secundarios.
 */
import { normalize } from '../utils/format.js';
import { getType } from '../constants/resource-types.js';

const byDateDesc = (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '');
const SORTERS = {
  recent: byDateDesc,
  oldest: (a, b) => -byDateDesc(a, b),
  title: (a, b) => a.title.localeCompare(b.title, 'es', { sensitivity: 'base' }),
  updated: (a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''),
};

export const SORT_OPTIONS = [
  { id: 'recent', label: 'Más recientes' },
  { id: 'oldest', label: 'Más antiguos' },
  { id: 'updated', label: 'Actualizados' },
  { id: 'title', label: 'Título (A-Z)' },
];

export const findById = (list, id) => list.find((item) => item.id === id) || null;

export const getCategoriesOf = (state, collectionId) =>
  state.categories.filter((c) => c.collectionId === collectionId).sort((a, b) => a.order - b.order);

export const getResourcesOf = (state, collectionId) =>
  state.resources.filter((r) => r.collectionId === collectionId);

export const getFavorites = (state) => state.resources.filter((r) => r.favorite);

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

export const sortCollections = (collections) =>
  [...collections].sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
