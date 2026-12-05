/**
 * Punto de entrada: compone router, store, vistas y controladores.
 */
import { store } from './core/store.js';
import { createRouter } from './core/router.js';
import { auth, validateApiUrl } from './services/auth.js';
import { theme } from './services/theme.js';
import { dataService } from './services/data-service.js';
import { createActions } from './controllers/actions.js';
import { hydrateIcons, icon } from './components/icons.js';
import { renderSidebar, sidebarControl } from './components/sidebar.js';
import { emptyState, skeletonGrid } from './components/ui.js';
import { modal } from './components/modal.js';
import { html, render, debounce, $ } from './utils/dom.js';
import { renderDashboard } from './views/dashboard.js';
import { renderResources, renderFavorites } from './views/resource-list.js';
import { renderCollections } from './views/collections.js';
import { renderCollectionDetail } from './views/collection-detail.js';

/* ---------- Elementos raíz ---------- */
const appEl = document.getElementById('app');
const loginEl = document.getElementById('login');
const viewEl = document.getElementById('view');
const searchEl = document.getElementById('global-search');

/* ---------- Rutas ---------- */
const VIEWS = {
  dashboard: { render: renderDashboard, title: 'Dashboard' },
  resources: { render: renderResources, title: 'Recursos' },
  favorites: { render: renderFavorites, title: 'Favoritos' },
  collections: { render: renderCollections, title: 'Colecciones' },
  collection: { render: renderCollectionDetail, title: 'Colección' },
};

const router = createRouter([
  { name: 'dashboard', path: '/' },
  { name: 'resources', path: '/resources' },
  { name: 'favorites', path: '/favorites' },
  { name: 'collections', path: '/collections' },
  { name: 'collection', path: '/collections/:id' },
]);

/* ---------- Render ---------- */
function renderView() {
  const state = store.getState();
  const route = router.current;
  if (!route) return;
  renderSidebar(state, route);

  if (state.status === 'loading' && !state.resources.length) {
    render(viewEl, skeletonGrid());
    return;
  }
  if (state.status === 'error') {
    render(
      viewEl,
      emptyState({
        iconName: 'alert',
        title: 'No se pudieron cargar los datos',
        text: state.error?.message || '',
        action: html`<button class="btn btn--primary" type="button" id="retry-btn">Reintentar</button>`,
      })
    );
    $('#retry-btn', viewEl)?.addEventListener('click', () => dataService.loadAll().catch(() => {}));
    return;
  }

  const view = VIEWS[route.name];
  if (!view) {
    render(viewEl, emptyState({ iconName: 'alert', title: 'Página no encontrada', action: html`<a class="btn" href="#/">Ir al dashboard</a>` }));
    return;
  }
  render(viewEl, view.render(state, route));
  const name = route.name === 'collection' ? state.collections.find((c) => c.id === route.params.id)?.name : view.title;
  document.title = `${name || view.title} · LinkManager`;
}

/* ---------- Autenticación ---------- */
const loginForm = $('#login-form');
const loginUi = {
  urlField: $('#login-url-field'),
  urlInput: $('#login-url'),
  urlError: $('#login-url-error'),
  tokenInput: $('#login-token'),
  tokenError: $('#login-error'),
  summary: $('#login-server-summary'),
  summaryValue: $('#login-server-value'),
};

/** Identificador corto y legible del servidor guardado (sin exponer la URL completa). */
function describeServer(url) {
  const id = new URL(url).pathname.split('/').filter(Boolean).at(-2) || '';
  return id ? `Conectado · …${id.slice(-8)}` : 'Conectado';
}

/** Con un servidor guardado se muestra un resumen; si no, el campo de URL. */
function setServerMode(editing) {
  const saved = auth.getApiUrl();
  const showField = editing || !saved;
  loginUi.urlField.hidden = !showField;
  loginUi.summary.hidden = showField;
  loginUi.urlInput.value = saved;
  if (!showField) loginUi.summaryValue.textContent = describeServer(saved);
}

function setTokenVisibility(visible) {
  const toggle = $('#login-toggle-token');
  loginUi.tokenInput.type = visible ? 'text' : 'password';
  toggle.setAttribute('aria-pressed', String(visible));
  toggle.setAttribute('aria-label', visible ? 'Ocultar clave' : 'Mostrar clave');
  toggle.innerHTML = String(icon(visible ? 'eyeOff' : 'eye', 'sm'));
}

const resetTokenVisibility = () => setTokenVisibility(false);

function showLogin() {
  modal.close();
  appEl.hidden = true;
  loginEl.hidden = false;
  setServerMode(false);
  resetTokenVisibility();
  (loginUi.urlField.hidden ? loginUi.tokenInput : loginUi.urlInput).focus();
}

async function startApp() {
  loginEl.hidden = true;
  appEl.hidden = false;
  router.start();
  await dataService.loadAll().catch(() => {});
}

function logout() {
  auth.clear();
  store.setState({ resources: [], collections: [], categories: [], status: 'idle' });
  showLogin();
}

function bindLogin() {
  const { urlInput, urlError, tokenInput, tokenError } = loginUi;

  $('#login-change-server').addEventListener('click', () => {
    setServerMode(true);
    urlInput.select();
  });

  $('#login-toggle-token').addEventListener('click', () => setTokenVisibility(tokenInput.type === 'password'));

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const apiUrl = urlInput.value.trim();
    const token = tokenInput.value.trim();
    const remember = loginForm.elements.remember.checked;
    const button = loginForm.querySelector('[type="submit"]');

    tokenError.textContent = '';
    urlError.textContent = validateApiUrl(apiUrl);
    urlInput.toggleAttribute('aria-invalid', Boolean(urlError.textContent));
    if (urlError.textContent) {
      setServerMode(true);
      urlInput.value = apiUrl;
      return urlInput.focus();
    }
    if (!token) {
      tokenError.textContent = 'Introduce tu clave de acceso.';
      return tokenInput.focus();
    }

    button.disabled = true;
    button.classList.add('is-loading');
    auth.setSession({ token, apiUrl, remember });
    try {
      await dataService.verifyToken();
      tokenInput.value = '';
      await startApp();
    } catch (err) {
      auth.clear();
      tokenError.textContent = err.message;
    } finally {
      button.disabled = false;
      button.classList.remove('is-loading');
    }
  });
}

/* ---------- Interacciones globales ---------- */
function bindGlobalEvents() {
  // Búsqueda global (con debounce para no re-renderizar en cada tecla).
  const applySearch = debounce((value) => {
    store.setState({ query: value });
    const route = router.current?.name;
    if (value && (route === 'dashboard' || route === 'notFound')) router.navigate('/resources');
  }, 150);
  searchEl.addEventListener('input', () => applySearch(searchEl.value.trim()));
  document.addEventListener('app:clear-search', () => (searchEl.value = ''));

  // Atajos de teclado: "/" buscar, "n" nuevo recurso.
  document.addEventListener('keydown', (event) => {
    const typing = event.target.closest('input, textarea, select, [contenteditable]');
    if (typing || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return;
    if (event.key === '/') {
      event.preventDefault();
      searchEl.focus();
    } else if (event.key === 'n') {
      event.preventDefault();
      actions.handlers['resource:create']({ dataset: {} });
    }
  });

  // Fallback de favicons: muestra la inicial si la imagen no carga.
  document.addEventListener(
    'error',
    (event) => {
      const img = event.target;
      if (img.tagName === 'IMG' && img.dataset.fallback) img.replaceWith(document.createTextNode(img.dataset.fallback));
    },
    true
  );

  // Token caducado o revocado → volver al login.
  window.addEventListener('app:unauthorized', logout);
}

/* ---------- Arranque ---------- */
const actions = createActions({ router, onLogout: logout, toggleTheme: () => theme.toggle() });
let lastRouteName = null;

function init() {
  hydrateIcons();
  localStorage.removeItem('lm:demo-db'); // limpieza de versiones anteriores
  document.querySelectorAll('[data-year]').forEach((el) => (el.textContent = new Date().getFullYear()));
  actions.bind();
  bindLogin();
  bindGlobalEvents();

  store.subscribe(renderView);
  router.onChange((route) => {
    sidebarControl.close();
    renderView();
    // Cambiar de filtro (query) no debe mover el scroll; cambiar de página sí.
    if (route.name !== lastRouteName) window.scrollTo({ top: 0 });
    lastRouteName = route.name;
  });

  if (auth.isAuthenticated()) startApp();
  else showLogin();
}

init();
