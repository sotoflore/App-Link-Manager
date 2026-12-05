/**
 * Servicio de datos: orquesta llamadas a la API y sincroniza el store.
 * Las vistas nunca llaman a la API directamente.
 */
import { api } from './api.js';
import { store } from '../core/store.js';
import { offlineCache } from './offline-cache.js';

const upsert = (list, entity) => {
  const index = list.findIndex((e) => e.id === entity.id);
  if (index === -1) return [entity, ...list];
  const copy = list.slice();
  copy[index] = entity;
  return copy;
};
const without = (list, id) => list.filter((e) => e.id !== id);
const patchState = (key, fn) => store.setState((s) => ({ [key]: fn(s[key]) }));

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
      store.setState({ ...data, status: 'ready', offline: false, snapshotAt: null });
      return { fromCache: false };
    } catch (error) {
      const snapshot = error.isNetworkError ? offlineCache.load() : null;
      if (snapshot) {
        store.setState({ ...snapshot.data, status: 'ready', offline: true, snapshotAt: snapshot.savedAt });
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

  async deleteResource(id) {
    await api.call('resources.delete', { id });
    patchState('resources', (list) => without(list, id));
  },

  /** Actualización optimista con rollback si falla. */
  async toggleFavorite(id) {
    const resource = store.getState().resources.find((r) => r.id === id);
    if (!resource) return;
    const favorite = !resource.favorite;
    patchState('resources', (list) => upsert(list, { ...resource, favorite }));
    try {
      const saved = await api.call('resources.update', { id, favorite });
      patchState('resources', (list) => upsert(list, saved));
    } catch (error) {
      patchState('resources', (list) => upsert(list, resource));
      throw error;
    }
    return favorite;
  },

  /* ---------- Colecciones ---------- */
  async saveCollection(data) {
    const saved = await api.call(data.id ? 'collections.update' : 'collections.create', data);
    patchState('collections', (list) => upsert(list, saved));
    return saved;
  },

  async deleteCollection(id, { deleteResources = false } = {}) {
    await api.call('collections.delete', { id, deleteResources });
    store.setState((s) => ({
      collections: without(s.collections, id),
      categories: s.categories.filter((c) => c.collectionId !== id),
      resources: deleteResources
        ? s.resources.filter((r) => r.collectionId !== id)
        : s.resources.map((r) => (r.collectionId === id ? { ...r, collectionId: '', categoryId: '' } : r)),
    }));
  },

  /* ---------- Categorías ---------- */
  async saveCategory(data) {
    const saved = await api.call(data.id ? 'categories.update' : 'categories.create', data);
    patchState('categories', (list) => upsert(list, saved));
    return saved;
  },

  /** Intercambia el orden con la categoría vecina (direction: -1 arriba, 1 abajo). */
  async moveCategory(id, direction) {
    const { categories } = store.getState();
    const current = categories.find((c) => c.id === id);
    if (!current) return;
    const siblings = categories
      .filter((c) => c.collectionId === current.collectionId)
      .sort((a, b) => a.order - b.order);
    const index = siblings.findIndex((c) => c.id === id);
    const neighbor = siblings[index + direction];
    if (!neighbor) return;

    // Reasigna órdenes consecutivos para corregir posibles duplicados.
    const reordered = siblings.slice();
    [reordered[index], reordered[index + direction]] = [neighbor, current];
    const changes = reordered
      .map((c, i) => ({ ...c, order: i + 1 }))
      .filter((c) => c.order !== categories.find((x) => x.id === c.id).order);

    patchState('categories', (list) => changes.reduce(upsert, list));
    try {
      await Promise.all(changes.map((c) => api.call('categories.update', { id: c.id, order: c.order })));
    } catch (error) {
      patchState('categories', (list) => siblings.reduce(upsert, list));
      throw error;
    }
  },

  async deleteCategory(id) {
    await api.call('categories.delete', { id });
    store.setState((s) => ({
      categories: without(s.categories, id),
      resources: s.resources.map((r) => (r.categoryId === id ? { ...r, categoryId: '' } : r)),
    }));
  },
};
