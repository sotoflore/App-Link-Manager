/**
 * LinkManager — Backend en Google Apps Script sobre Google Sheets.
 *
 * Expone una API JSON en un único endpoint (doPost) con el formato:
 *   { token: string, action: string, payload?: object }
 * y responde:
 *   { ok: true, data: any } | { ok: false, error: string, message?: string }
 *
 * Seguridad:
 *  - El token se guarda en Script Properties (API_TOKEN), nunca en el código.
 *  - Bloqueo temporal tras varios intentos fallidos (CacheService).
 *  - Escrituras serializadas con LockService para evitar condiciones de carrera.
 *  - Columnas en formato texto plano para evitar inyección de fórmulas.
 */

/* ------------------------------------------------------------------ */
/* Esquema                                                              */
/* ------------------------------------------------------------------ */

const SCHEMA = {
  resources: {
    sheet: 'Resources',
    fields: {
      id: 'string',
      title: 'string',
      url: 'string',
      description: 'string',
      type: 'string',
      tags: 'string',
      favorite: 'boolean',
      collectionId: 'string',
      categoryId: 'string',
      createdAt: 'string',
      updatedAt: 'string',
    },
  },
  collections: {
    sheet: 'Collections',
    fields: {
      id: 'string',
      name: 'string',
      description: 'string',
      color: 'string',
      createdAt: 'string',
      updatedAt: 'string',
    },
  },
  categories: {
    sheet: 'Categories',
    fields: {
      id: 'string',
      collectionId: 'string',
      name: 'string',
      order: 'number',
      createdAt: 'string',
      updatedAt: 'string',
    },
  },
};

const LIMITS = { title: 200, url: 2000, description: 1000, tags: 300, name: 80, short: 64 };
const AUTH = { maxAttempts: 10, windowSeconds: 600 };

/* ------------------------------------------------------------------ */
/* Entrada HTTP                                                         */
/* ------------------------------------------------------------------ */

function doGet() {
  return json_({ ok: true, data: { status: 'up' } });
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'BAD_REQUEST', message: 'JSON inválido' });
  }

  if (isLockedOut_()) {
    return json_({ ok: false, error: 'TOO_MANY_ATTEMPTS', message: 'Demasiados intentos. Espera unos minutos.' });
  }
  if (!isAuthorized_(body.token)) {
    registerFailedAttempt_();
    return json_({ ok: false, error: 'UNAUTHORIZED', message: 'Clave de acceso incorrecta' });
  }

  const handler = ROUTES[body.action];
  if (!handler) return json_({ ok: false, error: 'NOT_FOUND', message: 'Acción desconocida' });

  try {
    const data = handler.write
      ? withLock_(() => handler.fn(body.payload || {}))
      : handler.fn(body.payload || {});
    return json_({ ok: true, data: data });
  } catch (err) {
    const known = err && err.code;
    return json_({
      ok: false,
      error: known ? err.code : 'SERVER_ERROR',
      message: known ? err.message : 'Error interno',
    });
  }
}

/* ------------------------------------------------------------------ */
/* Rutas                                                                */
/* ------------------------------------------------------------------ */

const ROUTES = {
  'auth.verify': { fn: () => ({ valid: true }) },
  'data.bootstrap': {
    fn: () => ({
      resources: Repo.all('resources'),
      collections: Repo.all('collections'),
      categories: Repo.all('categories'),
    }),
  },

  'resources.create': { write: true, fn: (p) => Repo.insert('resources', Validate.resource(p, true)) },
  'resources.update': { write: true, fn: (p) => Repo.update('resources', requireId_(p), Validate.resource(p, false)) },
  'resources.delete': { write: true, fn: (p) => Repo.remove('resources', requireId_(p)) },

  'collections.create': { write: true, fn: (p) => Repo.insert('collections', Validate.collection(p, true)) },
  'collections.update': { write: true, fn: (p) => Repo.update('collections', requireId_(p), Validate.collection(p, false)) },
  'collections.delete': { write: true, fn: (p) => Services.deleteCollection(requireId_(p), !!p.deleteResources) },

  'categories.create': { write: true, fn: (p) => Services.createCategory(Validate.category(p, true)) },
  'categories.update': { write: true, fn: (p) => Repo.update('categories', requireId_(p), Validate.category(p, false)) },
  'categories.delete': { write: true, fn: (p) => Services.deleteCategory(requireId_(p)) },
};

/* ------------------------------------------------------------------ */
/* Servicios (reglas de negocio con efectos en cascada)                */
/* ------------------------------------------------------------------ */

const Services = {
  createCategory(data) {
    if (!Repo.findRow('collections', data.collectionId)) throw appError_('NOT_FOUND', 'Colección no encontrada');
    const siblings = Repo.all('categories').filter((c) => c.collectionId === data.collectionId);
    data.order = siblings.reduce((max, c) => Math.max(max, c.order || 0), 0) + 1;
    return Repo.insert('categories', data);
  },

  deleteCategory(id) {
    Repo.updateWhere('resources', (r) => r.categoryId === id, { categoryId: '' });
    return Repo.remove('categories', id);
  },

  deleteCollection(id, deleteResources) {
    if (deleteResources) {
      Repo.removeWhere('resources', (r) => r.collectionId === id);
    } else {
      Repo.updateWhere('resources', (r) => r.collectionId === id, { collectionId: '', categoryId: '' });
    }
    Repo.removeWhere('categories', (c) => c.collectionId === id);
    return Repo.remove('collections', id);
  },
};

/* ------------------------------------------------------------------ */
/* Validación                                                           */
/* ------------------------------------------------------------------ */

const Validate = {
  resource(p, isNew) {
    const out = {};
    if (isNew || 'title' in p) out.title = requiredText_(p.title, LIMITS.title, 'title');
    if (isNew || 'url' in p) out.url = url_(p.url);
    if (isNew || 'description' in p) out.description = text_(p.description, LIMITS.description);
    if (isNew || 'type' in p) out.type = text_(p.type, LIMITS.short) || 'other';
    if (isNew || 'tags' in p) out.tags = tags_(p.tags);
    if (isNew || 'favorite' in p) out.favorite = p.favorite === true;
    if (isNew || 'collectionId' in p) out.collectionId = text_(p.collectionId, LIMITS.short);
    if (isNew || 'categoryId' in p) out.categoryId = text_(p.categoryId, LIMITS.short);
    if (out.collectionId === '') out.categoryId = '';
    return out;
  },

  collection(p, isNew) {
    const out = {};
    if (isNew || 'name' in p) out.name = requiredText_(p.name, LIMITS.name, 'name');
    if (isNew || 'description' in p) out.description = text_(p.description, LIMITS.description);
    if (isNew || 'color' in p) out.color = text_(p.color, LIMITS.short) || 'slate';
    return out;
  },

  category(p, isNew) {
    const out = {};
    if (isNew) out.collectionId = requiredText_(p.collectionId, LIMITS.short, 'collectionId');
    if (isNew || 'name' in p) out.name = requiredText_(p.name, LIMITS.name, 'name');
    if (!isNew && 'order' in p) out.order = Number(p.order) || 0;
    return out;
  },
};

function text_(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function requiredText_(value, max, field) {
  const v = text_(value, max);
  if (!v) throw appError_('VALIDATION', 'El campo "' + field + '" es obligatorio');
  return v;
}

function url_(value) {
  const v = text_(value, LIMITS.url);
  if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(v)) throw appError_('VALIDATION', 'URL inválida');
  return v;
}

function tags_(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(',');
  const unique = [];
  list.forEach((t) => {
    const tag = String(t).trim().toLowerCase();
    if (tag && unique.indexOf(tag) === -1) unique.push(tag);
  });
  return unique.join(',').slice(0, LIMITS.tags);
}

function requireId_(p) {
  return requiredText_(p.id, LIMITS.short, 'id');
}

/* ------------------------------------------------------------------ */
/* Repositorio genérico sobre hojas                                     */
/* ------------------------------------------------------------------ */

const Repo = {
  all(key) {
    const sheet = getSheet_(key);
    const headers = headers_(key);
    const last = sheet.getLastRow();
    if (last < 2) return [];
    return sheet
      .getRange(2, 1, last - 1, headers.length)
      .getValues()
      .filter((row) => row[0] !== '')
      .map((row) => toEntity_(key, row));
  },

  findRow(key, id) {
    const sheet = getSheet_(key);
    if (sheet.getLastRow() < 2) return null;
    const cell = sheet
      .getRange(2, 1, sheet.getLastRow() - 1, 1)
      .createTextFinder(id)
      .matchEntireCell(true)
      .findNext();
    return cell ? cell.getRow() : null;
  },

  insert(key, data) {
    const now = new Date().toISOString();
    const entity = Object.assign({}, data, { id: Utilities.getUuid(), createdAt: now, updatedAt: now });
    const sheet = getSheet_(key);
    const row = headers_(key).map((h) => toCell_(entity[h]));
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, row.length).setValues([row]);
    return toEntity_(key, row);
  },

  update(key, id, patch) {
    const rowIndex = this.findRow(key, id);
    if (!rowIndex) throw appError_('NOT_FOUND', 'Registro no encontrado');
    const sheet = getSheet_(key);
    const headers = headers_(key);
    const range = sheet.getRange(rowIndex, 1, 1, headers.length);
    const current = toEntity_(key, range.getValues()[0]);
    const next = Object.assign(current, patch, { id: id, updatedAt: new Date().toISOString() });
    const row = headers.map((h) => toCell_(next[h]));
    range.setValues([row]);
    return toEntity_(key, row);
  },

  remove(key, id) {
    const rowIndex = this.findRow(key, id);
    if (!rowIndex) throw appError_('NOT_FOUND', 'Registro no encontrado');
    getSheet_(key).deleteRow(rowIndex);
    return { id: id };
  },

  /** Actualiza en bloque (una sola lectura y una sola escritura). */
  updateWhere(key, predicate, patch) {
    const sheet = getSheet_(key);
    const headers = headers_(key);
    const last = sheet.getLastRow();
    if (last < 2) return 0;
    const range = sheet.getRange(2, 1, last - 1, headers.length);
    const now = new Date().toISOString();
    let changed = 0;
    const rows = range.getValues().map((row) => {
      const entity = toEntity_(key, row);
      if (!predicate(entity)) return row;
      changed++;
      const next = Object.assign(entity, patch, { updatedAt: now });
      return headers.map((h) => toCell_(next[h]));
    });
    if (changed) range.setValues(rows);
    return changed;
  },

  /** Elimina filas que cumplan el predicado, de abajo hacia arriba. */
  removeWhere(key, predicate) {
    const sheet = getSheet_(key);
    const headers = headers_(key);
    const last = sheet.getLastRow();
    if (last < 2) return 0;
    const rows = sheet.getRange(2, 1, last - 1, headers.length).getValues();
    let removed = 0;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (predicate(toEntity_(key, rows[i]))) {
        sheet.deleteRow(i + 2);
        removed++;
      }
    }
    return removed;
  },
};

/* ------------------------------------------------------------------ */
/* Utilidades de hoja                                                   */
/* ------------------------------------------------------------------ */

function headers_(key) {
  return Object.keys(SCHEMA[key].fields);
}

function getSheet_(key) {
  const def = SCHEMA[key];
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(def.sheet);
  if (!sheet) sheet = createSheet_(ss, key);
  return sheet;
}

function createSheet_(ss, key) {
  const def = SCHEMA[key];
  const headers = headers_(key);
  const sheet = ss.insertSheet(def.sheet);
  sheet.getRange(1, 1, sheet.getMaxRows(), headers.length).setNumberFormat('@');
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  return sheet;
}

function toEntity_(key, row) {
  const fields = SCHEMA[key].fields;
  const entity = {};
  Object.keys(fields).forEach((name, i) => {
    const value = row[i];
    switch (fields[name]) {
      case 'boolean':
        entity[name] = value === true || String(value).toLowerCase() === 'true';
        break;
      case 'number':
        entity[name] = Number(value) || 0;
        break;
      default:
        entity[name] = value instanceof Date ? value.toISOString() : String(value == null ? '' : value);
    }
  });
  return entity;
}

function toCell_(value) {
  if (value == null) return '';
  return String(value);
}

/* ------------------------------------------------------------------ */
/* Autenticación                                                        */
/* ------------------------------------------------------------------ */

function isAuthorized_(token) {
  const expected = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
  if (!expected || typeof token !== 'string' || token.length !== expected.length) return false;
  // Comparación en tiempo constante.
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

function isLockedOut_() {
  const attempts = Number(CacheService.getScriptCache().get('auth_failures') || 0);
  return attempts >= AUTH.maxAttempts;
}

function registerFailedAttempt_() {
  const cache = CacheService.getScriptCache();
  const attempts = Number(cache.get('auth_failures') || 0) + 1;
  cache.put('auth_failures', String(attempts), AUTH.windowSeconds);
}

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function appError_(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------------------------------------------ */
/* Configuración inicial: ejecutar UNA vez desde el editor              */
/* ------------------------------------------------------------------ */

/**
 * Crea las hojas y genera un token si no existe.
 * Ver el token en: Ejecuciones → registro, o en Configuración del proyecto → Propiedades del script.
 */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SCHEMA).forEach((key) => getSheet_(key));
  const defaultSheet = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1) ss.deleteSheet(defaultSheet);

  const props = PropertiesService.getScriptProperties();
  let token = props.getProperty('API_TOKEN');
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('API_TOKEN', token);
  }
  Logger.log('Hojas listas. Tu token de acceso es: ' + token);
}

/** Genera un token nuevo (invalida el anterior). */
function rotateToken() {
  PropertiesService.getScriptProperties().deleteProperty('API_TOKEN');
  setup();
}

/** Desbloquea el acceso si se superó el límite de intentos. */
function resetLockout() {
  CacheService.getScriptCache().remove('auth_failures');
}
