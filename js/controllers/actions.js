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
import { openMoveForm } from '../forms/move-form.js';
import { openDataDialog } from '../forms/data-form.js';
import { findDuplicate } from '../utils/url.js';
import { plural } from '../utils/format.js';

const isOnline = () => !store.getState().offline && navigator.onLine;

/** Ejecuta una operación mostrando feedback y errores de forma uniforme. */
async function run(task, successMessage) {
  if (!isOnline()) {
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

/** Nombre legible de un destino: "Colección › Categoría". */
function describeLocation(collectionId, categoryId) {
  const collection = findById(state().collections, collectionId);
  if (!collection) return 'la bandeja de entrada';
  const category = findById(state().categories, categoryId);
  return category ? `${collection.name} › ${category.name}` : collection.name;
}

/** Duplicado entre los recursos activos y los de la papelera. */
function lookupDuplicate(url, excludeId) {
  const { resources, trash, collections } = state();
  const active = findDuplicate(resources, url, excludeId);
  const trashed = active ? null : findDuplicate(trash.resources, url, excludeId);
  const resource = active || trashed;
  if (!resource) return null;
  return { resource, inTrash: Boolean(trashed), collection: findById(collections, resource.collectionId) };
}

export function createActions({ router, onLogout, toggleTheme }) {
  const currentPath = () => location.hash.slice(1).split('?')[0] || '/';

  /**
   * Los filtros de listado viven en la URL: son enlazables y sobreviven a recargas.
   * Cambiar un filtro vuelve a la primera página.
   */
  const setQueryParam = (key, value) => {
    const params = new URLSearchParams(router.current?.query);
    if (value) params.set(key, value);
    else params.delete(key);
    params.delete('page');
    const search = params.toString();
    router.navigate(currentPath() + (search ? `?${search}` : ''));
  };

  const getCategories = (collectionId) => getCategoriesOf(state(), collectionId);

  const openResource = (resource, defaults) =>
    openResourceForm({
      resource,
      defaults,
      collections: sortCollections(state().collections),
      getCategories,
      findDuplicate: lookupDuplicate,
      fetchMeta: isOnline() ? (url) => dataService.fetchMeta(url) : null,
      onOpenDuplicate: async ({ resource: existing, inTrash }) => {
        if (inTrash) {
          await run(() => dataService.restore('resource', existing.id), 'Recurso restaurado');
          modal.close();
        } else openResource(findById(state().resources, existing.id));
      },
      onSubmit: (data) =>
        run(() => dataService.saveResource(data)).then((saved) => {
          modal.close();
          const where = describeLocation(saved.collectionId, saved.categoryId);
          toast.success(resource ? 'Recurso actualizado' : `Guardado en ${where}`);
        }),
    });

  const moveResource = (id, target) =>
    run(() => dataService.moveResource(id, target)).then((saved) => {
      if (saved) toast.success(`Movido a ${describeLocation(saved.collectionId, saved.categoryId)}`);
    });

  /** Reordenar con arrastrar y soltar (o flechas del teclado en el asa). */
  async function handleSort({ kind, ids, refocus }) {
    const task = kind === 'collection' ? () => dataService.reorderCollections(ids) : () => dataService.reorderCategories(ids);
    const saving = run(task).catch(() => {});
    // El cambio es optimista: en cuanto se vuelve a pintar, el foco regresa al asa movida.
    if (refocus) {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => document.querySelector(`[data-drag="${kind}"][data-id="${refocus}"] [data-drag-handle]`)?.focus())
      );
    }
    await saving;
  }

  /** Soltar un recurso sobre una colección (menú lateral) o una categoría. */
  function handleDrop({ kind, id, target }) {
    if (kind !== 'resource') return;
    const resource = findById(state().resources, id);
    if (!resource) return;
    const collectionId = target.collection || '';
    // En el menú lateral la colección es el destino: si ya está en ella, no se toca su categoría.
    if (target.keepCategory !== undefined && resource.collectionId === collectionId) return;
    moveResource(id, { collectionId, categoryId: target.category || '' }).catch(() => {});
  }

  const handlers = {
    /* Recursos */
    'resource:create': (el) => openResource(null, { collectionId: el.dataset.collection || '', categoryId: el.dataset.category || '' }),
    'resource:edit': (el) => openResource(findById(state().resources, el.dataset.id)),
    'resource:favorite': (el) =>
      run(() => dataService.toggleFavorite(el.dataset.id)).then((fav) => toast.success(fav ? 'Añadido a favoritos' : 'Quitado de favoritos')),
    'resource:move': (el) => {
      const resource = findById(state().resources, el.dataset.id);
      if (!resource) return;
      openMoveForm({
        resource,
        collections: sortCollections(state().collections),
        getCategories,
        onSubmit: (target) => moveResource(resource.id, target).then(modal.close),
      });
    },
    async 'resource:delete'(el) {
      const resource = findById(state().resources, el.dataset.id);
      if (!resource) return;
      await run(() => dataService.deleteResource(resource.id));
      toast.undo(`"${resource.title}" se movió a la papelera`, () =>
        run(() => dataService.restore('resource', resource.id), 'Recurso restaurado').catch(() => {})
      );
    },

    /* Links rotos */
    async 'link:check'(el) {
      el.disabled = true;
      el.classList.add('is-loading');
      const saved = await run(() => dataService.checkLink(el.dataset.id)).finally(() => {
        if (el.isConnected) {
          el.disabled = false;
          el.classList.remove('is-loading');
        }
      });
      if (saved.linkStatus === 'broken') toast.error(`Sigue sin funcionar (${saved.linkError})`);
      else toast.success('¡El link vuelve a funcionar!');
    },
    'link:dismiss': (el) => run(() => dataService.dismissLink(el.dataset.id), 'Marcado como funcional'),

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
        title: 'Enviar colección a la papelera',
        message: `"${collection.name}" y sus categorías irán a la papelera (podrás restaurarlas durante 7 días). Por defecto, sus recursos se conservan en la bandeja de entrada.`,
        confirmLabel: 'Enviar a la papelera',
        options: [{ name: 'deleteResources', label: 'Enviar también sus recursos a la papelera' }],
      });
      if (!result) return;
      await run(() => dataService.deleteCollection(collection.id, { deleteResources: result.deleteResources }));
      toast.undo(`"${collection.name}" se movió a la papelera`, () =>
        run(() => dataService.restore('collection', collection.id), 'Colección restaurada').catch(() => {})
      );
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
    async 'category:delete'(el) {
      const category = findById(state().categories, el.dataset.id);
      if (!category) return;
      await run(() => dataService.deleteCategory(category.id));
      toast.undo(`Categoría "${category.name}" en la papelera; sus recursos quedan sin categoría`, () =>
        run(() => dataService.restore('category', category.id), 'Categoría restaurada').catch(() => {})
      );
    },

    /* Papelera */
    'trash:restore': (el) => run(() => dataService.restore(el.dataset.kind, el.dataset.id), 'Restaurado'),
    async 'trash:purge'(el) {
      const ok = await confirmDialog({
        title: 'Eliminar definitivamente',
        message: 'Se eliminará para siempre. Esta acción no se puede deshacer.',
        confirmLabel: 'Eliminar para siempre',
      });
      if (ok) await run(() => dataService.purge(el.dataset.kind, el.dataset.id), 'Eliminado definitivamente');
    },
    async 'trash:empty'() {
      const ok = await confirmDialog({
        title: 'Vaciar papelera',
        message: 'Todo lo que hay en la papelera se eliminará para siempre. Esta acción no se puede deshacer.',
        confirmLabel: 'Vaciar papelera',
      });
      if (ok) await run(() => dataService.emptyTrash(), 'Papelera vaciada');
    },

    /* Importar / exportar */
    'data:open': () => {
      sidebarControl.close();
      openDataDialog({
        getState: state,
        canImport: isOnline(),
        onImport: (payload) =>
          run(() => dataService.importBulk(payload)).then((result) => {
            modal.close();
            const extra = result.skipped ? ` (${plural(result.skipped, 'link inválido omitido', 'links inválidos omitidos')})` : '';
            toast.success(`Importados ${plural(result.resources.length, 'recurso', 'recursos')}${extra}`);
          }),
      });
    },

    /* Filtros y vista */
    'filter:type': (el) => setQueryParam('type', el.dataset.value === 'all' ? '' : el.dataset.value),
    'filter:tag': (el) => setQueryParam('tag', el.dataset.value),
    'filter:sort': (el) => {
      setFilter({ sort: el.value });
      setQueryParam('page', '');
    },
    'filter:clear': () => {
      store.setState({ query: '' });
      document.dispatchEvent(new CustomEvent('app:clear-search'));
      router.navigate(currentPath());
    },
    'view:mode': (el) => {
      const viewMode = el.dataset.value === 'compact' ? 'compact' : 'cards';
      store.setState({ viewMode });
      try {
        localStorage.setItem('lm:view-mode', viewMode);
      } catch {
        /* Sin almacenamiento: la preferencia dura la sesión. */
      }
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

    // Contador de visitas: clic normal, con Ctrl/Cmd o con la rueda (auxclick).
    const trackVisit = (event) => {
      if (event.type === 'auxclick' && event.button !== 1) return;
      const link = event.target.closest('a[data-visit]');
      if (link) dataService.registerVisit(link.dataset.visit);
    };
    root.addEventListener('click', trackVisit);
    root.addEventListener('auxclick', trackVisit);
  }

  return { bind, handlers, openResource, handleSort, handleDrop };
}
