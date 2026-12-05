/**
 * Router basado en hash: '#/collections/:id' → { name, params }.
 * Funciona en cualquier hosting estático sin configurar reescrituras.
 */
export function createRouter(routes) {
  const compiled = routes.map((route) => {
    const keys = [];
    const pattern = route.path.replace(/:(\w+)/g, (_, key) => {
      keys.push(key);
      return '([^/]+)';
    });
    return { ...route, keys, regex: new RegExp(`^${pattern}/?$`) };
  });

  const listeners = new Set();
  let current = null;
  let started = false;

  function resolve() {
    const [path = '/', search = ''] = (location.hash.slice(1) || '/').split('?');
    const query = Object.fromEntries(new URLSearchParams(search));
    for (const route of compiled) {
      const match = path.match(route.regex);
      if (match) {
        const params = Object.fromEntries(route.keys.map((k, i) => [k, decodeURIComponent(match[i + 1])]));
        return { name: route.name, params, query };
      }
    }
    return { name: 'notFound', params: {}, query };
  }

  function handleChange() {
    current = resolve();
    listeners.forEach((listener) => listener(current));
  }

  return {
    start() {
      if (!started) window.addEventListener('hashchange', handleChange);
      started = true;
      handleChange();
    },
    onChange(listener) {
      listeners.add(listener);
    },
    get current() {
      return current;
    },
    navigate(path) {
      location.hash = path;
    },
  };
}
