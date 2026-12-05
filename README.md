# LinkManager — Administrador de links y recursos

App web (HTML + CSS + JS vanilla, sin dependencias ni build) para guardar links y recursos,
organizarlos en **colecciones** y **categorías**, marcarlos como **favoritos** y verlos en un **dashboard**.
La base de datos es **Google Sheets**, expuesta como API mediante **Google Apps Script**, protegida con un **token**.

---

## Arquitectura

```
Navegador (HTML/CSS/JS)  ──POST JSON {token, action, payload}──▶  Apps Script Web App  ──▶  Google Sheets
                         ◀──────────── {ok, data | error} ────────                         (Resources, Collections, Categories)
```

```
├── index.html                  Shell de la app (login + layout)
├── manifest.webmanifest        Manifest PWA (iconos, accesos directos, "Compartir con")
├── sw.js                       Service Worker (caché del shell y uso sin conexión)
├── assets/
│   ├── favicon.svg
│   └── icons/                  Iconos PWA (192, 512, maskable, apple-touch)
├── css/
│   ├── tokens.css              Design tokens (colores, tipografía, espaciado, radios, sombras, tema oscuro)
│   ├── base.css                Reset y estilos de elementos
│   ├── layout.css              Sidebar, topbar, grids, login (mobile-first)
│   ├── components.css          Botones, inputs, cards, badges, chips, modal, toasts, empty states…
│   └── utilities.css           Utilidades puntuales
├── js/
│   ├── main.js                 Composición: router + store + vistas + controladores
│   ├── pwa.js                  Registro del SW, botón de instalación, aviso de actualización, conexión
│   ├── config.js               Constantes (prefijo de storage, timeout, host permitido)
│   ├── core/                   store (estado reactivo), router (hash), selectors (consultas puras)
│   ├── services/               auth (sesión: URL + clave), api + cliente HTTP, data-service, theme
│   ├── controllers/actions.js  Acciones de usuario por delegación de eventos [data-action]
│   ├── views/                  Dashboard, Recursos, Favoritos, Colecciones, Detalle de colección
│   ├── forms/                  Formularios de recurso, colección y categoría
│   ├── components/             UI reutilizable (cards, modal, toast, sidebar, iconos)
│   ├── constants/              Tipos de recurso y colores de colección
│   └── utils/                  DOM/plantillas seguras, formato, validaciones
└── apps-script/Code.gs         Backend (copiar en Apps Script)
```

**Principios aplicados**
- Separación de responsabilidades: *vistas* solo generan HTML, *controladores* manejan acciones, *servicios* hablan con la API, *store* guarda el estado.
- Un único punto de acceso a la API (`api.call(action, payload)`); la URL del servidor se configura en el login, no en el código.
- Plantillas con escape automático (`html```) para evitar XSS; URLs limitadas a `http(s)`.
- Render agrupado por frame, búsqueda con *debounce*, favoritos con actualización optimista y *rollback*.
- Backend con validación, `LockService` (escrituras concurrentes seguras), formato texto plano (sin inyección de fórmulas), comparación de token en tiempo constante y bloqueo temporal tras 10 intentos fallidos.
- Accesible: `<dialog>` nativo, foco visible, `aria-*`, navegación por teclado, `prefers-reduced-motion`.

**Funcionalidades**
- Recursos con título, URL, descripción, tipo (27 tipos en 4 grupos: Aprendizaje, Desarrollo, Diseño, Otros), tags, colección, categoría y favorito.
- El tipo se **sugiere automáticamente** a partir de la URL (YouTube → Video, GitHub → Repositorio, Figma → Diseño…).
- Colecciones con color; dentro, **categorías** que puedes crear, renombrar, reordenar (↑ ↓) y eliminar.
- Dashboard: totales, añadidos recientes, distribución por tipo, favoritos y colecciones.
- Búsqueda global (sin acentos), filtros por tipo y tag, ordenación.
- Tema claro/oscuro, diseño responsive (sidebar deslizable en móvil).
- Atajos: `/` buscar · `n` nuevo recurso · `Esc` cerrar modal.
- **PWA**: instalable en escritorio y móvil, funciona sin conexión en modo lectura, accesos directos y "Compartir con" (ver abajo).

---

## Paso a paso (lo que tienes que hacer tú)

### 1. Crear la hoja de cálculo
1. Ve a [sheets.new](https://sheets.new) y ponle un nombre, por ejemplo **LinkManager DB**.
2. No hace falta crear columnas: el script crea las hojas `Resources`, `Collections` y `Categories`.

### 2. Añadir el backend (Apps Script)
1. En la hoja: **Extensiones → Apps Script**.
2. Borra el contenido de `Código.gs` y pega todo el contenido de `apps-script/Code.gs`.
3. Guarda (💾).

### 3. Ejecutar la configuración inicial y obtener tu token
1. En la barra superior selecciona la función **`setup`** y pulsa **Ejecutar**.
2. Google pedirá permisos: **Revisar permisos → tu cuenta → Configuración avanzada → Ir a (proyecto) → Permitir**. (Es tu propio script; el aviso es normal.)
3. Abre **Registro de ejecución**: verás `Tu token de acceso es: xxxxxxxx…`. **Cópialo y guárdalo** en un gestor de contraseñas.
   - También lo encuentras en **Configuración del proyecto (⚙️) → Propiedades del script → `API_TOKEN`**.
   - Si quieres tu propio token, edita ahí el valor de `API_TOKEN` (usa uno largo y aleatorio).

### 4. Publicar como aplicación web
1. **Implementar → Nueva implementación**.
2. Tipo (⚙️): **Aplicación web**.
3. *Ejecutar como*: **Yo**. *Quién tiene acceso*: **Cualquier usuario** (la protección la da el token).
4. **Implementar** y copia la **URL de la aplicación web** (termina en `/exec`).

### 5. Abrir la app e iniciar sesión
Los módulos ES necesitan servirse por HTTP (no abras `index.html` con doble clic):

```bash
python -m http.server 5500     # o: npx serve .   o la extensión "Live Server" de VS Code
```

Abre `http://localhost:5500` y en **Iniciar sesión** escribe:
- **URL del servidor**: la URL `…/exec` del paso 4.
- **Clave de acceso**: el token del paso 3.

La URL se guarda en el navegador: las siguientes veces solo se pide la clave. Para usar otro servidor pulsa **Cambiar** en la pantalla de acceso.

### 6. Publicar la web (opcional)
Es un sitio estático: súbelo a **GitHub Pages**, **Netlify** (arrastrar la carpeta), **Vercel** o **Cloudflare Pages**. No requiere build.

---

## PWA (aplicación instalable)

**Requisito:** la app debe servirse por **HTTPS** (GitHub Pages, Netlify, Vercel… lo hacen automáticamente) o desde `localhost`. Con `file://` no funciona.

| Funcionalidad | Cómo funciona |
|---|---|
| Instalar | Chrome/Edge: botón **Instalar aplicación** del menú lateral (o el icono ⊕ de la barra de direcciones). Android: menú ⋮ → *Instalar app*. iPhone/iPad (Safari): **Compartir → Añadir a pantalla de inicio**. |
| Sin conexión | La interfaz se guarda en caché. Tus datos se copian en el dispositivo cada vez que cambian; sin internet se muestran en **modo lectura** (indicador "Sin conexión"). Al volver la conexión se sincroniza solo. Guardar o editar requiere conexión. |
| Accesos directos | Mantén pulsado (móvil) o clic derecho (escritorio) sobre el icono: *Nuevo recurso*, *Favoritos*, *Colecciones*. |
| Compartir con | En **Android**, con la app instalada, comparte un link desde cualquier app (YouTube, Chrome…) y elige **LinkManager**: se abre el formulario con URL, título y tipo ya rellenos. |
| Actualizaciones | Al publicar cambios, la app muestra **"Hay una nueva versión — Actualizar"**. |

**Al publicar cambios:** si añades, renombras o eliminas archivos, actualiza la lista `APP_SHELL` en `sw.js` y sube la constante `VERSION` (`'v1'` → `'v2'`). Si solo modificas archivos existentes no hace falta: el Service Worker siempre intenta la red primero.

**Privacidad:** la API (Google) nunca se guarda en caché. La copia local de datos respeta "Mantener la sesión iniciada" (si no se marca, se borra al cerrar la pestaña) y se elimina al pulsar **Salir**.

## Mantenimiento

| Situación | Qué hacer |
|---|---|
| Cambiaste `Code.gs` | **Implementar → Gestionar implementaciones → ✏️ Editar → Versión: Nueva versión → Implementar**. La URL no cambia. Si creas una *nueva implementación*, la URL sí cambia. |
| Quieres cambiar el token | Ejecuta `rotateToken` y mira el registro. Vuelve a iniciar sesión en la app. |
| "Demasiados intentos fallidos" | Espera 10 minutos o ejecuta `resetLockout`. |
| Error "Respuesta inválida" | Revisa que la URL termine en `/exec` y que el acceso sea "Cualquier usuario". |
| Backup | **Archivo → Hacer una copia** de la hoja, o descargarla como `.xlsx`. |

## Notas de seguridad
- El token es la única llave: no lo publiques. Ni el token ni la URL están en el código; ambos se escriben en el login.
- La app solo acepta URLs `https://script.google.com/…/exec`, así el token no puede enviarse a otro servidor por error.
- "Recordar en este dispositivo" guarda el token en `localStorage`; desmárcalo en equipos compartidos (se usa `sessionStorage`).
- Los favicons se cargan desde el servicio público de Google (`google.com/s2/favicons`), que recibe el dominio de cada link.
- Límites de Apps Script (cuenta gratuita): ~20.000 llamadas/día, más que suficiente para uso personal. Cada operación tarda ~0,5–2 s.

## API (referencia)
`POST {API_URL}` con cuerpo `text/plain`: `{ "token": "...", "action": "...", "payload": {...} }`

| Acción | Payload |
|---|---|
| `auth.verify` | — |
| `data.bootstrap` | — → `{ resources, collections, categories }` |
| `resources.create` / `resources.update` | `{ id?, title, url, description, type, tags, favorite, collectionId, categoryId }` |
| `resources.delete` | `{ id }` |
| `collections.create` / `collections.update` | `{ id?, name, description, color }` |
| `collections.delete` | `{ id, deleteResources? }` |
| `categories.create` / `categories.update` | `{ id?, collectionId, name, order? }` |
| `categories.delete` | `{ id }` (sus recursos pasan a "Sin categoría") |
