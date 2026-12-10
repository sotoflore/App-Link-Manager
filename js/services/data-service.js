/**
 * Servicio de datos: orquesta llamadas a la API y sincroniza el store.
 * Las vistas nunca llaman a la API directamente.
 *
 * El servidor devuelve también lo eliminado (deletedAt != ''). Aquí se separa:
 * `resources/collections/categories` contienen solo lo activo y `trash` lo
 * que está en la papelera, así el resto de la app no tiene que filtrar.
 */
import { api } from './api.js';
import { store } from '../core/store.js';
import { offlineCache } from './offline-cache.js';
import { TRASH_DAYS } from '../core/selectors.js';

const upsert = (list, entity) => {
  const index = list.findIndex((e) => e.id === entity.id);
  if (index === -1) return [entity, ...list];
  const copy = list.slice();
  copy[index] = entity;
  return copy;
};
const without = (list, id) => list.filter((e) => e.id !== id);
const patchState = (key, fn) => store.setState((s) => ({ [key]: fn(s[key]) }));
const patchTrash = (key, fn) => store.setState((s) => ({ trash: { ...s.trash, [key]: fn(s.trash[key]) } }));
const EMPTY_TRASH = { resources: [], collections: [], categories: [] };

/** Separa activos y papelera (lo caducado se oculta aunque el servidor aún no lo haya borrado). */
function splitData(data) {
  const cutoff = new Date(Date.now() - TRASH_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const live = (e) => !e.deletedAt;
  const inTrash = (e) => e.deletedAt && e.deletedAt >= cutoff;
  const pick = (key, fn) => (data[key] || []).filter(fn);
  return {
    resources: pick('resources', live),
    collections: pick('collections', live),
    categories: pick('categories', live),
    trash: {
      resources: pick('resources', inTrash),
      collections: pick('collections', inTrash),
      categories: pick('categories', inTrash),
    },
  };
}

/**
 * Réplica local de la purga del servidor. `pick(kind, entity)` decide qué
 * elementos de la papelera se eliminan; las colecciones arrastran sus
 * categorías y los recursos que se eliminaron con ellas.
 */
function purgeLocal(state, pick) {
  const { trash } = state;
  const stamp = new Map(trash.collections.filter((c) => pick('collection', c)).map((c) => [c.id, c.deletedAt]));
  const inPurged = (e) => stamp.has(e.collectionId);
  const categoryIds = new Set(trash.categories.filter((c) => pick('category', c) || inPurged(c)).map((c) => c.id));
  const removeResource = (r) => pick('resource', r) || (inPurged(r) && r.deletedAt === stamp.get(r.collectionId));
  const fix = (r) => {
    if (inPurged(r)) return { ...r, collectionId: '', categoryId: '' };
    if (categoryIds.has(r.categoryId)) return { ...r, categoryId: '' };
    return r;
  };
  return {
    resources: state.resources.map(fix),
    trash: {
      collections: trash.collections.filter((c) => !stamp.has(c.id)),
      categories: trash.categories.filter((c) => !categoryIds.has(c.id)),
      resources: trash.resources.filter((r) => !removeResource(r)).map(fix),
    },
  };
}

/** Ejecuta un cambio optimista y lo revierte si la API falla. */
async function optimistic(apply, request, rollback) {
  apply();
  try {
    return await request();
  } catch (error) {
    rollback();
    throw error;
  }
}

export const dataService = {
  verifyToken: () => api.call('auth.verify'),

  /**
   * Descarga todos los datos. Si no hay conexión y existe una copia local,
   * la usa en modo lectura (offline: true).
   */
  async loadAll() {
    store.setState({ status: 'loading', error: null });
    try {
      const data = await api.call('data.bootstrap');
      store.setState({ ...splitData(data), status: 'ready', offline: false, snapshotAt: null });
      return { fromCache: false };
    } catch (error) {
      const snapshot = error.isNetworkError ? offlineCache.load() : null;
      if (snapshot) {
        store.setState({ trash: EMPTY_TRASH, ...snapshot.data, status: 'ready', offline: true, snapshotAt: snapshot.savedAt });
        return { fromCache: true };
      }
      store.setState({ status: 'error', error });
      throw error;
    }
  },

  /* ---------- Recursos ---------- */
  async saveResource(data) {
    const action = data.id ? 'resources.update' : 'resources.create';
    const saved = await api.call(action, data);
    patchState('resources', (list) => upsert(list, saved));
    return saved;
  },

  /** Envía el recurso a la papelera. */
  async deleteResource(id) {
    const trashed = await api.call('resources.delete', { id });
    patchState('resources', (list) => without(list, id));
    patchTrash('resources', (list) => upsert(list, trashed));
  },

  /** Actualización optimista con rollback si falla. */
  async toggleFavorite(id) {
    const resource = store.getState().resources.find((r) => r.id === id);
    if (!resource) return;
    const favorite = !resource.favorite;
    const saved = await optimistic(
      () => patchState('resources', (list) => upsert(list, { ...resource, favorite })),
      () => api.call('resources.update', { id, favorite }),
      () => patchState('resources', (list) => upsert(list, resource))
    );
    patchState('resources', (list) => upsert(list, saved));
    return favorite;
  },

  /** Mueve un recurso a otra colección/categoría (arrastrar y soltar u "Organizar"). */
  async moveResource(id, { collectionId = '', categoryId = '' }) {
    const resource = store.getState().resources.find((r) => r.id === id);
    if (!resource) return null;
    if (resource.collectionId === collectionId && (resource.categoryId || '') === (categoryId || '')) return resource;
    const saved = await optimistic(
      () => patchState('resources', (list) => upsert(list, { ...resource, collectionId, categoryId: collectionId ? categoryId : '' })),
      () => api.call('resources.update', { id, collectionId, categoryId: collectionId ? categoryId : '' }),
      () => patchState('resources', (list) => upsert(list, resource))
    );
    patchState('resources', (list) => upsert(list, saved));
    return saved;
  },

  /** Cuenta una visita. Es "best effort": si falla no molesta al usuario. */
  async registerVisit(id) {
    const state = store.getState();
    const resource = state.resources.find((r) => r.id === id);
    if (!resource || state.offline || !navigator.onLine) return;
    const visited = { ...resource, visits: (resource.visits || 0) + 1, lastVisitedAt: new Date().toISOString() };
    patchState('resources', (list) => upsert(list, visited));
    try {
      const saved = await api.call('resources.visit', { id });
      patchState('resources', (list) => upsert(list, saved));
    } catch {
      /* Se conserva el valor optimista; se corregirá en la próxima carga. */
    }
  },

  fetchMeta: (url) => api.call('meta.fetch', { url }, { timeoutMs: 15000 }),

  /* ---------- Links rotos ---------- */
  async checkLink(id) {
    const saved = await api.call('links.check', { id }, { timeoutMs: 45000 });
    patchState('resources', (list) => upsert(list, saved));
    return saved;
  },

  async dismissLink(id) {
    const saved = await api.call('links.dismiss', { id });
    patchState('resources', (list) => upsert(list, saved));
    return saved;
  },

  /* ---------- Colecciones ---------- */
  async saveCollection(data) {
    const saved = await api.call(data.id ? 'collections.update' : 'collections.create', data);
    patchState('collections', (list) => upsert(list, saved));
    return saved;
  },

  /** Envía la colección (y sus categorías, y opcionalmente sus recursos) a la papelera. */
  async deleteCollection(id, { deleteResources = false } = {}) {
    const trashed = await api.call('collections.delete', { id, deleteResources });
    const stamp = trashed.deletedAt;
    store.setState((s) => {
      const ownCategories = s.categories.filter((c) => c.collectionId === id);
      const ownResources = s.resources.filter((r) => r.collectionId === id);
      return {
        collections: without(s.collections, id),
        categories: s.categories.filter((c) => c.collectionId !== id),
        resources: deleteResources
          ? s.resources.filter((r) => r.collectionId !== id)
          : s.resources.map((r) => (r.collectionId === id ? { ...r, collectionId: '', categoryId: '' } : r)),
        trash: {
          collections: [trashed, ...s.trash.collections],
          categories: [...ownCategories.map((c) => ({ ...c, deletedAt: stamp })), ...s.trash.categories],
          resources: deleteResources
            ? [...ownResources.map((r) => ({ ...r, deletedAt: stamp })), ...s.trash.resources]
            : s.trash.resources,
        },
      };
    });
  },

  /** Guarda el orden manual de las colecciones (lista completa de ids). */
  async reorderCollections(ids) {
    const before = store.getState().collections;
    const position = new Map(ids.map((id, i) => [id, i + 1]));
    await optimistic(
      () => patchState('collections', (list) => list.map((c) => (position.has(c.id) ? { ...c, order: position.get(c.id) } : c))),
      () => api.call('collections.reorder', { ids }),
      () => store.setState({ collections: before })
    );
  },

  /* ---------- Categorías ---------- */
  async saveCategory(data) {
    const saved = await api.call(data.id ? 'categories.update' : 'categories.create', data);
    patchState('categories', (list) => upsert(list, saved));
    return saved;
  },

  /** Guarda el orden de las categorías de una colección (lista completa de ids). */
  async reorderCategories(ids) {
    const before = store.getState().categories;
    const position = new Map(ids.map((id, i) => [id, i + 1]));
    await optimistic(
      () => patchState('categories', (list) => list.map((c) => (position.has(c.id) ? { ...c, order: position.get(c.id) } : c))),
      () => api.call('categories.reorder', { ids }),
      () => store.setState({ categories: before })
    );
  },

  /** Envía la categoría a la papelera. Sus recursos aparecen como "Sin categoría" hasta restaurarla. */
  async deleteCategory(id) {
    const trashed = await api.call('categories.delete', { id });
    patchState('categories', (list) => without(list, id));
    patchTrash('categories', (list) => upsert(list, trashed));
  },

  /* ---------- Papelera ---------- */
  async restore(kind, id) {
    const restored = await api.call('trash.restore', { kind, id });
    store.setState((s) => {
      const { trash } = s;
      const back = (e) => ({ ...e, deletedAt: '' });
      if (kind === 'resource') {
        return { resources: upsert(s.resources, restored), trash: { ...trash, resources: without(trash.resources, id) } };
      }
      if (kind === 'category') {
        return { categories: upsert(s.categories, restored), trash: { ...trash, categories: without(trash.categories, id) } };
      }
      const original = trash.collections.find((c) => c.id === id);
      const sameBatch = (e) => e.collectionId === id && e.deletedAt === original?.deletedAt;
      return {
        collections: upsert(s.collections, restored),
        categories: [...s.categories, ...trash.categories.filter(sameBatch).map(back)],
        resources: [...trash.resources.filter(sameBatch).map(back), ...s.resources],
        trash: {
          collections: without(trash.collections, id),
          categories: trash.categories.filter((c) => !sameBatch(c)),
          resources: trash.resources.filter((r) => !sameBatch(r)),
        },
      };
    });
    return restored;
  },

  async purge(kind, id) {
    await api.call('trash.purge', { kind, id });
    store.setState((s) => purgeLocal(s, (k, e) => k === kind && e.id === id));
  },

  async emptyTrash() {
    await api.call('trash.empty');
    store.setState((s) => purgeLocal(s, () => true));
  },

  /* ---------- Importación ---------- */
  async importBulk(payload) {
    const result = await api.call('import.bulk', payload, { timeoutMs: 180000 });
    store.setState((s) => ({
      collections: [...s.collections, ...result.collections],
      categories: [...s.categories, ...result.categories],
      resources: [...result.resources, ...s.resources],
    }));
    return result;
  },
};
