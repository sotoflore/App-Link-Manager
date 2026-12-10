/**
 * Importación y exportación de la biblioteca.
 *  - Importar: marcadores del navegador (HTML "Netscape", lo que exportan
 *    Chrome, Edge, Firefox y Safari) y copias de seguridad JSON de esta app.
 *  - Exportar: JSON (copia de seguridad completa), CSV (hojas de cálculo) y
 *    HTML de marcadores (para volver a importarlos en un navegador).
 */
import { detectTypeFromUrl } from '../constants/resource-types.js';
import { COLLECTION_COLORS } from '../constants/collection-colors.js';
import { canonicalUrl } from '../utils/url.js';
import { normalize, parseTags } from '../utils/format.js';
import { escapeHtml } from '../utils/dom.js';
import { getCategoriesOf, sortCollections } from '../core/selectors.js';

const BACKUP_APP = 'LinkManager';
const MAX_TAGS_LENGTH = 300;

/* ------------------------------------------------------------------ */
/* Lectura de archivos                                                  */
/* ------------------------------------------------------------------ */

/**
 * Lee un archivo y devuelve una lista normalizada de elementos:
 * { title, url, description, type, tags, favorite, createdAt, folders: [] , ... }
 * más, en copias JSON, los metadatos de colecciones.
 */
export async function readImportFile(file) {
  const text = await file.text();
  const looksJson = /\.json$/i.test(file.name) || /^\s*[{[]/.test(text);
  return looksJson ? parseBackup(text) : parseBookmarks(text);
}

/** Marcadores HTML: la ruta de carpetas de cada link se guarda en `folders`. */
export function parseBookmarks(text) {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const anchors = [...doc.querySelectorAll('a[href]')];
  if (!anchors.length) throw new Error('El archivo no contiene marcadores.');

  const items = anchors
    .filter((a) => /^https?:\/\//i.test(a.getAttribute('href')))
    .map((a) => {
      const url = a.getAttribute('href');
      const added = Number(a.getAttribute('add_date'));
      const dd = a.closest('dt')?.nextElementSibling;
      return {
        title: (a.textContent || '').trim() || url,
        url,
        description: dd?.tagName === 'DD' ? dd.textContent.trim().split('\n')[0] : '',
        type: detectTypeFromUrl(url) || 'other',
        tags: a.getAttribute('tags') || '',
        favorite: false,
        createdAt: added ? new Date(added * 1000).toISOString() : '',
        folders: folderPath(a),
      };
    });
  return { format: 'bookmarks', items, collectionsMeta: new Map() };
}

/** Nombres de las carpetas que contienen el enlace, de fuera hacia dentro. */
function folderPath(anchor) {
  const path = [];
  for (let el = anchor.parentElement; el; el = el.parentElement) {
    if (el.tagName !== 'DL') continue;
    const heading = el.previousElementSibling;
    if (heading?.tagName !== 'H3') continue;
    // La barra de marcadores y "Otros marcadores" son contenedores del navegador, no carpetas del usuario.
    if (heading.hasAttribute('personal_toolbar_folder') || heading.hasAttribute('unfiled_bookmarks_folder')) continue;
    path.unshift(heading.textContent.trim());
  }
  return path.filter(Boolean);
}

/** Copia de seguridad JSON de LinkManager. */
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El archivo JSON no es válido.');
  }
  if (!data || data.app !== BACKUP_APP || !Array.isArray(data.resources)) {
    throw new Error('Este JSON no es una copia de seguridad de LinkManager.');
  }
  const collections = new Map((data.collections || []).map((c) => [c.id, c]));
  const categories = new Map((data.categories || []).map((c) => [c.id, c]));
  const items = data.resources.map((r) => {
    const collection = collections.get(r.collectionId);
    const category = collection && categories.get(r.categoryId);
    return {
      title: r.title,
      url: r.url,
      description: r.description || '',
      type: r.type || 'other',
      tags: r.tags || '',
      favorite: r.favorite === true,
      image: r.image || '',
      visits: r.visits || 0,
      lastVisitedAt: r.lastVisitedAt || '',
      createdAt: r.createdAt || '',
      folders: [collection?.name, category?.name].filter(Boolean),
    };
  });
  // Conserva color, descripción y categorías vacías de cada colección.
  const collectionsMeta = new Map(
    [...collections.values()].map((c) => [
      normalize(c.name),
      {
        description: c.description || '',
        color: c.color || '',
        order: c.order || 0,
        categories: [...categories.values()]
          .filter((k) => k.collectionId === c.id)
          .sort((a, b) => (a.order || 0) - (b.order || 0))
          .map((k) => k.name),
      },
    ])
  );
  return { format: 'backup', items, collectionsMeta };
}

/* ------------------------------------------------------------------ */
/* Preparación de la importación                                        */
/* ------------------------------------------------------------------ */

/**
 * Construye el payload de `import.bulk`.
 *
 * @param {object} parsed resultado de readImportFile
 * @param {object} state  estado actual (para fusionar por nombre y detectar duplicados)
 * @param {object} options
 * @param {'folders'|'inbox'|'collection'} options.mode
 *   folders: carpeta → colección, subcarpeta → categoría (se fusiona con las existentes del mismo nombre)
 *   inbox: todo a la bandeja de entrada, con los nombres de carpeta como tags
 *   collection: todo dentro de una colección existente (subcarpeta → categoría)
 * @param {string} [options.collectionId] destino del modo "collection"
 * @param {boolean} options.skipDuplicates
 */
export function buildImportPayload(parsed, state, { mode, collectionId = '', skipDuplicates = true }) {
  const payload = { collections: [], categories: [], resources: [] };
  const seen = new Set(skipDuplicates ? [...state.resources, ...state.trash.resources].map((r) => canonicalUrl(r.url)) : []);
  const entries = new Map();
  let refCount = 0;
  let duplicates = 0;
  let colorIndex = 0;

  const existingEntry = (collection) => ({
    id: collection.id,
    categories: new Map(getCategoriesOf(state, collection.id).map((k) => [normalize(k.name), { id: k.id }])),
  });

  const resolveCollection = (name) => {
    const key = normalize(name);
    if (entries.has(key)) return entries.get(key);
    const existing = state.collections.find((c) => normalize(c.name) === key);
    let entry;
    if (existing) entry = existingEntry(existing);
    else {
      const meta = parsed.collectionsMeta.get(key) || {};
      const collection = {
        ref: `c${++refCount}`,
        name: name.slice(0, 80),
        description: meta.description || '',
        color: meta.color || COLLECTION_COLORS[(colorIndex++ * 7) % COLLECTION_COLORS.length].id,
        categories: [],
      };
      payload.collections.push(collection);
      entry = { ref: collection.ref, collection, categories: new Map() };
    }
    entries.set(key, entry);
    (parsed.collectionsMeta.get(key)?.categories || []).forEach((cat) => resolveCategory(entry, cat));
    return entry;
  };

  const resolveCategory = (entry, name) => {
    const key = normalize(name);
    if (!entry.categories.has(key)) {
      const category = { ref: `k${++refCount}`, name: name.slice(0, 80) };
      if (entry.collection) entry.collection.categories.push(category);
      else payload.categories.push({ ...category, collectionId: entry.id });
      entry.categories.set(key, { ref: category.ref });
    }
    return entry.categories.get(key);
  };

  const target = mode === 'collection' ? state.collections.find((c) => c.id === collectionId) : null;
  if (target) entries.set(`#target`, existingEntry(target));

  parsed.items.forEach((item) => {
    const key = canonicalUrl(item.url);
    if (seen.has(key)) {
      duplicates++;
      return;
    }
    seen.add(key);

    const { folders = [], ...resource } = item;
    // En marcadores, la carpeta más interna; en copias JSON, la categoría original.
    const subfolder = parsed.format === 'backup' ? folders[1] : folders.length > 1 ? folders[folders.length - 1] : '';
    let collection = null;
    let category = null;
    if (mode === 'folders' && folders.length) {
      collection = resolveCollection(folders[0]);
      if (subfolder) category = resolveCategory(collection, subfolder);
    } else if (target) {
      collection = entries.get('#target');
      const name = parsed.format === 'backup' ? subfolder : folders[folders.length - 1];
      if (name) category = resolveCategory(collection, name);
    } else if (mode === 'inbox' && folders.length) {
      const tags = [...parseTags(resource.tags), ...folders.map((f) => normalize(f).replace(/[,\s]+/g, '-'))];
      resource.tags = [...new Set(tags)].join(',').slice(0, MAX_TAGS_LENGTH);
    }

    payload.resources.push({
      ...resource,
      collectionRef: collection?.ref || '',
      collectionId: collection?.id || '',
      categoryRef: category?.ref || '',
      categoryId: category?.id || '',
    });
  });

  return { payload, duplicates };
}

/* ------------------------------------------------------------------ */
/* Exportación                                                          */
/* ------------------------------------------------------------------ */

const today = () => new Date().toISOString().slice(0, 10);

export function download(filename, content, mime) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const stripTrash = ({ deletedAt, ...rest }) => rest;

export function exportJson(state) {
  const backup = {
    app: BACKUP_APP,
    version: 1,
    exportedAt: new Date().toISOString(),
    collections: state.collections.map(stripTrash),
    categories: state.categories.map(stripTrash),
    resources: state.resources.map(stripTrash),
  };
  download(`linkmanager-${today()}.json`, JSON.stringify(backup, null, 2), 'application/json');
}

/** Evita que Excel/Sheets interpreten celdas como fórmulas. */
const csvCell = (value) => {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function exportCsv(state) {
  const collections = new Map(state.collections.map((c) => [c.id, c.name]));
  const categories = new Map(state.categories.map((c) => [c.id, c.name]));
  const header = ['titulo', 'url', 'descripcion', 'tipo', 'tags', 'favorito', 'coleccion', 'categoria', 'visitas', 'ultima_visita', 'creado', 'actualizado'];
  const rows = state.resources.map((r) => [
    r.title,
    r.url,
    r.description,
    r.type,
    r.tags,
    r.favorite ? 'sí' : 'no',
    collections.get(r.collectionId) || '',
    categories.get(r.categoryId) || '',
    r.visits || 0,
    r.lastVisitedAt || '',
    r.createdAt,
    r.updatedAt,
  ]);
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  download(`linkmanager-${today()}.csv`, `﻿${csv}`, 'text/csv;charset=utf-8');
}

export function exportBookmarks(state) {
  const seconds = (iso) => Math.floor((new Date(iso).getTime() || Date.now()) / 1000);
  const link = (r, indent) =>
    `${indent}<DT><A HREF="${escapeHtml(r.url)}" ADD_DATE="${seconds(r.createdAt)}"${r.tags ? ` TAGS="${escapeHtml(r.tags)}"` : ''}>${escapeHtml(r.title)}</A>\n` +
    (r.description ? `${indent}<DD>${escapeHtml(r.description)}\n` : '');
  const folder = (name, body, indent) => `${indent}<DT><H3>${escapeHtml(name)}</H3>\n${indent}<DL><p>\n${body}${indent}</DL><p>\n`;

  const collectionIds = new Set(state.collections.map((c) => c.id));
  let body = '';
  sortCollections(state.collections).forEach((collection) => {
    const own = state.resources.filter((r) => r.collectionId === collection.id);
    const categories = getCategoriesOf(state, collection.id);
    const categoryIds = new Set(categories.map((c) => c.id));
    let inner = categories
      .map((cat) => folder(cat.name, own.filter((r) => r.categoryId === cat.id).map((r) => link(r, '      ')).join(''), '    '))
      .join('');
    inner += own.filter((r) => !categoryIds.has(r.categoryId)).map((r) => link(r, '    ')).join('');
    body += folder(collection.name, inner, '  ');
  });
  body += state.resources.filter((r) => !collectionIds.has(r.collectionId)).map((r) => link(r, '  ')).join('');

  const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<!-- Exportado desde LinkManager -->
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
${body}</DL><p>
`;
  download(`linkmanager-marcadores-${today()}.html`, html, 'text/html;charset=utf-8');
}
