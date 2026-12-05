/**
 * Integración PWA: registro del Service Worker, aviso de actualización,
 * botón de instalación y detección de conexión.
 */
import { toast } from './components/toast.js';

/* ---------- Service Worker ---------- */
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // En desarrollo con file:// o http no local el SW no está disponible.
  if (!window.isSecureContext) return;

  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;

  // Cuando un SW nuevo toma el control, se ofrece recargar (nunca se recarga solo).
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    toast.action('Hay una nueva versión de LinkManager.', 'Actualizar', () => {
      reloading = true;
      location.reload();
    });
  });

  const register = async () => {
    try {
      const registration = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      // Comprueba actualizaciones al volver a la app.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') registration.update().catch(() => {});
      });
    } catch (error) {
      console.warn('No se pudo registrar el Service Worker', error);
    }
  };

  // Se registra tras la carga para no competir con los recursos iniciales.
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

/* ---------- Instalación ---------- */
export function setupInstallPrompt(button) {
  let deferredPrompt = null;
  const isStandalone = () =>
    matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    button.hidden = isStandalone();
  });

  button.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    button.hidden = true;
    if (outcome === 'accepted') toast.success('Instalando LinkManager…');
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    button.hidden = true;
  });
}

/* ---------- Conexión ---------- */
export function watchConnection({ onOnline, onOffline }) {
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  if (!navigator.onLine) onOffline();
}
