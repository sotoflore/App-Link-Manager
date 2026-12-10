/**
 * Store reactivo mínimo (patrón observable).
 * Las notificaciones se agrupan por frame para evitar renders redundantes.
 */
export function createStore(initialState) {
  let state = initialState;
  const listeners = new Set();
  let scheduled = false;

  const notify = () => {
    scheduled = false;
    listeners.forEach((listener) => listener(state));
  };

  return {
    getState: () => state,

    setState(patch) {
      const next = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...next };
      if (!scheduled) {
        scheduled = true;
        requestAnimationFrame(notify);
      }
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const storedViewMode = () => {
  try {
    return localStorage.getItem('lm:view-mode') === 'compact' ? 'compact' : 'cards';
  } catch {
    return 'cards';
  }
};

export const store = createStore({
  status: 'idle', // idle | loading | ready | error
  error: null,
  // Solo elementos activos; lo eliminado vive en `trash` (ver data-service).
  resources: [],
  collections: [],
  categories: [],
  trash: { resources: [], collections: [], categories: [] },
  viewMode: storedViewMode(), // cards | compact
  query: '',
  offline: false, // true cuando se muestran datos de la copia local
  snapshotAt: null,
  filters: { sort: 'recent' },
});
