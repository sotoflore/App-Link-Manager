/**
 * Controlador de acciones de usuario.
 * Toda interacción declarada con [data-action] en el HTML llega aquí por
 * delegación de eventos: las vistas solo describen, el controlador actúa.
 */
import { store } from '../core/store.js';
import { findById, getCategoriesOf, sortCollections } from '../core/selectors.js';
import { dataService } from '../services/data-service.js';
import { modal, confirmDialog } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { sidebarControl } from '../components/sidebar.js';
import { openResourceForm } from '../forms/resource-form.js';
import { openCollectionForm } from '../forms/collection-form.js';
import { openCategoryForm } from '../forms/category-form.js';

/** Ejecuta una operación mostrando feedback y errores de forma uniforme. */
async function run(task, successMessage) {
  if (store.getState().offline || !navigator.onLine) {
    const message = 'Sin conexión: los cambios no se pueden guardar ahora.';
    toast.error(message);
    throw new Error(message);
  }
  try {
    const result = await task();
    if (successMessage) toast.success(successMessage);
    return result;
  } catch (error) {
    toast.error(error.message || 'Algo salió mal');
    if (error.isAuthError) window.dispatchEvent(new CustomEvent('app:unauthorized'));
    throw error;
  }
}

const state = () => store.getState();
const setFilter = (patch) => store.setState((s) => ({ filters: { ...s.filters, ...patch } }));

export function createActions({ router, onLogout, toggleTheme }) {
  const currentPath = () => location.hash.slice(1).split('?')[0] || '/';

  /** Los filtros de listado viven en la URL: son enlazables y sobreviven a recargas. */
  const setQueryParam = (key, value) => {
    const params = new URLSearchParams(router.current?.query);
    if (value) params.set(key, value);
    else params.delete(key);
    const search = params.toString();
    router.navigate(currentPath() + (search ? `?${search}` : ''));
  };

  const openResource = (resource, defaults) =>
    openResourceForm({
      resource,
      defaults,
      collections: sortCollections(state().collections),
      getCategories: (collectionId) => getCategoriesOf(state(), collectionId),
      onSubmit: (data) =>
        run(() => dataService.saveResource(data), resource ? 'Recurso actualizado' : 'Recurso guardado').then(modal.close),
    });

  const handlers = {
    /* Recursos */
    'resource:create': (el) => openResource(null, { collectionId: el.dataset.collection || '', categoryId: el.dataset.category || '' }),
    'resource:edit': (el) => openResource(findById(state().resources, el.dataset.id)),
    'resource:favorite': (el) =>
      run(() => dataService.toggleFavorite(el.dataset.id)).then((fav) => toast.success(fav ? 'Añadido a favoritos' : 'Quitado de favoritos')),
    async 'resource:delete'(el) {
      const resource = findById(state().resources, el.dataset.id);
      if (!resource) return;
      const ok = await confirmDialog({ title: 'Eliminar recurso', message: `¿Seguro que quieres eliminar "${resource.title}"? Esta acción no se puede deshacer.` });
      if (ok) await run(() => dataService.deleteResource(resource.id), 'Recurso eliminado');
    },

    /* Colecciones */
    'collection:create': () =>
      openCollectionForm({
        onSubmit: (data) =>
          run(() => dataService.saveCollection(data), 'Colección creada').then((saved) => {
            modal.close();
            router.navigate(`/collections/${saved.id}`);
          }),
      }),
    'collection:edit': (el) =>
      openCollectionForm({
        collection: findById(state().collections, el.dataset.id),
        onSubmit: (data) => run(() => dataService.saveCollection(data), 'Colección actualizada').then(modal.close),
      }),
    async 'collection:delete'(el) {
      const collection = findById(state().collections, el.dataset.id);
      if (!collection) return;
      const result = await confirmDialog({
        title: 'Eliminar colección',
        message: `Se eliminará "${collection.name}" y sus categorías. Por defecto, sus recursos se conservan sin colección.`,
        options: [{ name: 'deleteResources', label: 'Eliminar también sus recursos' }],
      });
      if (!result) return;
      await run(() => dataService.deleteCollection(collection.id, { deleteResources: result.deleteResources }), 'Colección eliminada');
      router.navigate('/collections');
    },

    /* Categorías */
    'category:create': (el) =>
      openCategoryForm({
        collectionId: el.dataset.collection,
        onSubmit: (data) => run(() => dataService.saveCategory(data), 'Categoría creada').then(modal.close),
      }),
    'category:edit': (el) =>
      openCategoryForm({
        category: findById(state().categories, el.dataset.id),
        onSubmit: (data) => run(() => dataService.saveCategory(data), 'Categoría actualizada').then(modal.close),
      }),
    'category:move': (el) => run(() => dataService.moveCategory(el.dataset.id, Number(el.dataset.direction))),
    async 'category:delete'(el) {
      const category = findById(state().categories, el.dataset.id);
      if (!category) return;
      const ok = await confirmDialog({
        title: 'Eliminar categoría',
        message: `Se eliminará "${category.name}". Sus recursos pasarán a "Sin categoría".`,
      });
      if (ok) await run(() => dataService.deleteCategory(category.id), 'Categoría eliminada');
    },

    /* Filtros */
    'filter:type': (el) => setQueryParam('type', el.dataset.value === 'all' ? '' : el.dataset.value),
    'filter:tag': (el) => setQueryParam('tag', el.dataset.value),
    'filter:sort': (el) => setFilter({ sort: el.value }),
    'filter:clear': () => {
      store.setState({ query: '' });
      document.dispatchEvent(new CustomEvent('app:clear-search'));
      router.navigate(currentPath());
    },

    /* Shell */
    'sidebar:open': () => sidebarControl.open(),
    'sidebar:close': () => sidebarControl.close(),
    'theme:toggle': () => toggleTheme(),
    'auth:logout': () => onLogout(),
  };

  /** Registra la delegación de eventos sobre el documento. */
  function bind(root = document) {
    root.addEventListener('click', (event) => {
      const el = event.target.closest('[data-action]');
      if (!el || el.tagName === 'SELECT') return;
      const handler = handlers[el.dataset.action];
      if (!handler) return;
      event.preventDefault();
      Promise.resolve(handler(el, event)).catch(() => {});
    });

    root.addEventListener('change', (event) => {
      const el = event.target.closest('select[data-action]');
      if (el) handlers[el.dataset.action]?.(el, event);
    });
  }

  return { bind, handlers, openResource };
}
