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

export const store = createStore({
  status: 'idle', // idle | loading | ready | error
  error: null,
  resources: [],
  collections: [],
  categories: [],
  query: '',
  offline: false, // true cuando se muestran datos de la copia local
  snapshotAt: null,
  filters: { sort: 'recent' },
});
