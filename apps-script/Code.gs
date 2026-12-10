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
 *
 * Tareas automáticas (instaladas por setup()):
 *  - dailyMaintenance: vacía de la papelera lo que lleva más de 7 días y
 *    comprueba los links que no se han revisado en la última semana.
 */

/* ------------------------------------------------------------------ */
/* Esquema                                                              */
/* ------------------------------------------------------------------ */

// IMPORTANTE: los campos nuevos se añaden SIEMPRE al final; las columnas de la
// hoja se leen por posición y las hojas existentes se amplían automáticamente.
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
      image: 'string',
      visits: 'number',
      lastVisitedAt: 'string',
      linkStatus: 'string', // '' (sin comprobar) | 'ok' | 'broken'
      linkError: 'string',
      linkCheckedAt: 'string',
      deletedAt: 'string',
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
      order: 'number',
      deletedAt: 'string',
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
      deletedAt: 'string',
    },
  },
};

const LIMITS = { title: 200, url: 2000, description: 1000, tags: 300, name: 80, short: 64, importMax: 5000 };
const AUTH = { maxAttempts: 10, windowSeconds: 600 };
const TRASH_DAYS = 7;
const LINK_CHECK = { everyDays: 7, batchSize: 15, timeBudgetMs: 4.5 * 60 * 1000 };
const DAY_MS = 24 * 60 * 60 * 1000;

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
  // Devuelve también lo que está en la papelera (deletedAt != ''); el cliente lo separa.
  'data.bootstrap': {
    fn: () => ({
      resources: Repo.all('resources'),
      collections: Repo.all('collections'),
      categories: Repo.all('categories'),
    }),
  },

  'resources.create': { write: true, fn: (p) => Repo.insert('resources', Validate.resource(p, true)) },
  'resources.update': { write: true, fn: (p) => Services.updateResource(requireId_(p), Validate.resource(p, false)) },
  'resources.delete': { write: true, fn: (p) => Services.trash('resources', requireId_(p)) },
  'resources.visit': { write: true, fn: (p) => Services.registerVisit(requireId_(p)) },

  'collections.create': { write: true, fn: (p) => Services.createCollection(Validate.collection(p, true)) },
  'collections.update': { write: true, fn: (p) => Repo.update('collections', requireId_(p), Validate.collection(p, false)) },
  'collections.delete': { write: true, fn: (p) => Services.trashCollection(requireId_(p), !!p.deleteResources) },
  'collections.reorder': { write: true, fn: (p) => Services.reorder('collections', p.ids) },

  'categories.create': { write: true, fn: (p) => Services.createCategory(Validate.category(p, true)) },
  'categories.update': { write: true, fn: (p) => Repo.update('categories', requireId_(p), Validate.category(p, false)) },
  'categories.delete': { write: true, fn: (p) => Services.trash('categories', requireId_(p)) },
  'categories.reorder': { write: true, fn: (p) => Services.reorder('categories', p.ids) },

  'trash.restore': { write: true, fn: (p) => Trash.restore(kind_(p.kind), requireId_(p)) },
  'trash.purge': { write: true, fn: (p) => Trash.purgeOne(kind_(p.kind), requireId_(p)) },
  'trash.empty': { write: true, fn: () => Trash.purge(() => true) },

  'meta.fetch': { fn: (p) => Meta.fetch(url_(p.url)) },
  'links.check': { fn: (p) => Links.checkOne(requireId_(p)) },
  'links.dismiss': { write: true, fn: (p) => Repo.update('resources', requireId_(p), { linkStatus: 'ok', linkError: '' }, { touch: false }) },

  'import.bulk': { write: true, fn: (p) => Import.bulk(p) },
};

/* ------------------------------------------------------------------ */
/* Servicios (reglas de negocio con efectos en cascada)                */
/* ------------------------------------------------------------------ */

const Services = {
  updateResource(id, patch) {
    return Repo.update('resources', id, (current) => {
      // Si cambia la URL, el resultado de la última comprobación ya no vale.
      if ('url' in patch && patch.url !== current.url) {
        return Object.assign({}, patch, { linkStatus: '', linkError: '', linkCheckedAt: '' });
      }
      return patch;
    });
  },

  registerVisit(id) {
    return Repo.update(
      'resources',
      id,
      (current) => ({ visits: (current.visits || 0) + 1, lastVisitedAt: new Date().toISOString() }),
      { touch: false }
    );
  },

  createCollection(data) {
    data.order = nextOrder_(Repo.all('collections'));
    return Repo.insert('collections', data);
  },

  createCategory(data) {
    const collection = Repo.get('collections', data.collectionId);
    if (!collection || collection.deletedAt) throw appError_('NOT_FOUND', 'Colección no encontrada');
    data.order = nextOrder_(Repo.all('categories').filter((c) => c.collectionId === data.collectionId));
    return Repo.insert('categories', data);
  },

  /** Envía a la papelera un recurso o una categoría (sus recursos quedan "Sin categoría" hasta restaurarla). */
  trash(key, id) {
    return Repo.update(key, id, { deletedAt: new Date().toISOString() }, { touch: false });
  },

  /**
   * Envía la colección y sus categorías a la papelera con la misma marca de tiempo,
   * para poder restaurarlas juntas. Los recursos se envían también (deleteResources)
   * o se conservan sin colección.
   */
  trashCollection(id, deleteResources) {
    // La marca de tiempo identifica el lote: no debe coincidir con la de algo eliminado antes por separado.
    const used = {};
    Repo.all('categories').concat(Repo.all('resources')).forEach((e) => e.collectionId === id && e.deletedAt && (used[e.deletedAt] = true));
    let time = Date.now();
    while (used[new Date(time).toISOString()]) time++;
    const stamp = new Date(time).toISOString();
    const collection = Repo.update('collections', id, { deletedAt: stamp }, { touch: false });
    Repo.updateWhere('categories', (c) => c.collectionId === id && !c.deletedAt, { deletedAt: stamp }, { touch: false });
    if (deleteResources) {
      Repo.updateWhere('resources', (r) => r.collectionId === id && !r.deletedAt, { deletedAt: stamp }, { touch: false });
    } else {
      Repo.updateWhere('resources', (r) => r.collectionId === id && !r.deletedAt, { collectionId: '', categoryId: '' });
    }
    return collection;
  },

  /** Guarda el orden dado por la lista de ids (1, 2, 3…). */
  reorder(key, ids) {
    if (!Array.isArray(ids) || !ids.length) throw appError_('VALIDATION', 'Lista de ids vacía');
    const position = {};
    ids.slice(0, 1000).forEach((id, i) => (position[String(id)] = i + 1));
    Repo.updateWhere(key, (e) => e.id in position, (e) => ({ order: position[e.id] }), { touch: false });
    return { ids: ids };
  },
};

function nextOrder_(list) {
  return list.reduce((max, e) => Math.max(max, e.order || 0), 0) + 1;
}

/* ------------------------------------------------------------------ */
/* Papelera                                                             */
/* ------------------------------------------------------------------ */

const Trash = {
  restore(key, id) {
    const item = Repo.get(key, id);
    if (!item) throw appError_('NOT_FOUND', 'Registro no encontrado');
    if (!item.deletedAt) return item;

    if (key === 'categories') {
      const parent = Repo.get('collections', item.collectionId);
      if (!parent || parent.deletedAt) throw appError_('VALIDATION', 'Su colección está en la papelera: restaura primero la colección.');
    }
    if (key === 'collections') {
      // Devuelve lo que se envió a la papelera junto con ella (misma marca de tiempo).
      const sameBatch = (e) => e.collectionId === id && e.deletedAt === item.deletedAt;
      Repo.updateWhere('categories', sameBatch, { deletedAt: '' }, { touch: false });
      Repo.updateWhere('resources', sameBatch, { deletedAt: '' }, { touch: false });
    }
    return Repo.update(key, id, { deletedAt: '' }, { touch: false });
  },

  purgeOne(key, id) {
    const match = (e) => e.id === id;
    const none = () => false;
    return this.purge(null, {
      collections: key === 'collections' ? match : none,
      categories: key === 'categories' ? match : none,
      resources: key === 'resources' ? match : none,
    });
  },

  /**
   * Elimina definitivamente lo que está en la papelera y cumple `predicate`
   * (o los predicados por tipo de `perKind`). Las colecciones arrastran sus
   * categorías y los recursos que se enviaron a la papelera con ellas.
   */
  purge(predicate, perKind) {
    const pick = (key) => (perKind ? perKind[key] : predicate);
    const trashed = (key) => Repo.all(key).filter((e) => e.deletedAt && pick(key)(e));

    const collections = trashed('collections');
    const collectionStamp = {};
    collections.forEach((c) => (collectionStamp[c.id] = c.deletedAt));
    const inPurgedCollection = (e) => e.collectionId in collectionStamp;

    const categoryIds = {};
    trashed('categories').forEach((c) => (categoryIds[c.id] = true));
    Repo.all('categories').forEach((c) => inPurgedCollection(c) && (categoryIds[c.id] = true));

    const resourceIds = {};
    trashed('resources').forEach((r) => (resourceIds[r.id] = true));

    const removed = Repo.removeWhere(
      'resources',
      (r) => resourceIds[r.id] || (inPurgedCollection(r) && r.deletedAt === collectionStamp[r.collectionId])
    );
    // Lo que queda y apuntaba a algo eliminado pierde la referencia.
    Repo.updateWhere(
      'resources',
      (r) => inPurgedCollection(r) || categoryIds[r.categoryId],
      (r) => (inPurgedCollection(r) ? { collectionId: '', categoryId: '' } : { categoryId: '' }),
      { touch: false }
    );
    Repo.removeWhere('categories', (c) => categoryIds[c.id]);
    Repo.removeWhere('collections', (c) => c.id in collectionStamp);
    return { resources: removed, categories: Object.keys(categoryIds).length, collections: collections.length };
  },

  purgeExpired() {
    const cutoff = new Date(Date.now() - TRASH_DAYS * DAY_MS).toISOString();
    return this.purge((e) => e.deletedAt < cutoff);
  },
};

function kind_(value) {
  const map = { resource: 'resources', category: 'categories', collection: 'collections' };
  if (!map[value]) throw appError_('VALIDATION', 'Tipo inválido');
  return map[value];
}

/* ------------------------------------------------------------------ */
/* Metadatos de páginas (título, descripción, imagen)                  */
/* ------------------------------------------------------------------ */

const Meta = {
  fetch(url) {
    const cache = CacheService.getScriptCache();
    const cacheKey = 'meta_' + hash_(url);
    const cached = cache.get(cacheKey);
    if (cached) return JSON.parse(cached);

    let response;
    try {
      response = UrlFetchApp.fetch(url, {
        muteHttpExceptions: true,
        followRedirects: true,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LinkManager/1.0)', 'Accept-Language': 'es,en;q=0.8' },
      });
    } catch (err) {
      const detail = String((err && err.message) || err);
      // Sin el permiso "conectarse a servicios externos" UrlFetchApp falla siempre.
      if (/permission|permiso|authoriz|autoriz/i.test(detail)) {
        throw appError_('META_FAILED', 'Falta autorizar el acceso a páginas externas: en el editor de Apps Script ejecuta "setup", acepta los permisos y publica una nueva versión.');
      }
      throw appError_('META_FAILED', 'No se pudo acceder a la página: ' + detail.slice(0, 200));
    }
    const contentType = String(headerValue_(response.getHeaders(), 'Content-Type'));
    if (response.getResponseCode() >= 400) throw appError_('META_FAILED', 'La página respondió con error ' + response.getResponseCode());

    const result = { title: '', description: '', image: '', siteName: '' };
    if (/html|xml/i.test(contentType) || !contentType) {
      const page = response.getContentText().slice(0, 400000);
      const meta = parseMetaTags_(page);
      const titleTag = (page.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
      result.title = clean_(meta['og:title'] || meta['twitter:title'] || titleTag, LIMITS.title);
      result.description = clean_(meta['og:description'] || meta['twitter:description'] || meta.description, LIMITS.description);
      result.siteName = clean_(meta['og:site_name'], LIMITS.name);
      const image = meta['og:image:secure_url'] || meta['og:image'] || meta['twitter:image'] || meta['twitter:image:src'];
      const absolute = image ? resolveUrl_(url, decodeEntities_(image.trim())) : '';
      result.image = /^https?:\/\//i.test(absolute) && absolute.length <= LIMITS.url ? absolute : '';
    }
    cache.put(cacheKey, JSON.stringify(result), 6 * 60 * 60);
    return result;
  },
};

function parseMetaTags_(page) {
  const out = {};
  const tags = page.match(/<meta\s[^>]*>/gi) || [];
  tags.forEach((tag) => {
    const key = attr_(tag, 'property') || attr_(tag, 'name');
    const content = attr_(tag, 'content');
    if (key && content && !(key.toLowerCase() in out)) out[key.toLowerCase()] = content;
  });
  return out;
}

function attr_(tag, name) {
  const m = tag.match(new RegExp('\\s' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i'));
  return m ? m[2] || m[3] || m[4] || '' : '';
}

function decodeEntities_(text) {
  return String(text || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function clean_(text, max) {
  return decodeEntities_(text).replace(/\s+/g, ' ').trim().slice(0, max);
}

function resolveUrl_(base, ref) {
  if (/^https?:\/\//i.test(ref)) return ref;
  const m = base.match(/^(https?:)\/\/([^/?#]+)([^?#]*)/i);
  if (!m) return '';
  if (ref.indexOf('//') === 0) return m[1] + ref;
  if (ref.charAt(0) === '/') return m[1] + '//' + m[2] + ref;
  const dir = m[3].replace(/[^/]*$/, '') || '/';
  return m[1] + '//' + m[2] + dir + ref;
}

function headerValue_(headers, name) {
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : '';
}

/* ------------------------------------------------------------------ */
/* Comprobación de links                                                */
/* ------------------------------------------------------------------ */

const Links = {
  /** Comprueba un recurso ahora mismo (botón "Comprobar de nuevo"). */
  checkOne(id) {
    const resource = Repo.get('resources', id);
    if (!resource) throw appError_('NOT_FOUND', 'Registro no encontrado');
    const result = this.checkMany([resource.url])[0];
    return withLock_(() => Repo.update('resources', id, result, { touch: false }));
  },

  /** Devuelve { linkStatus, linkError, linkCheckedAt } por URL (peticiones en paralelo). */
  checkMany(urls) {
    const now = new Date().toISOString();
    const requests = urls.map((url) => ({
      url: url,
      method: 'get',
      muteHttpExceptions: true,
      followRedirects: true,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LinkManager/1.0)' },
    }));
    return fetchAllSafe_(requests).map((outcome) => Object.assign(classify_(outcome), { linkCheckedAt: now }));
  },
};

/** Como UrlFetchApp.fetchAll, pero un error de red no tumba todo el lote. */
function fetchAllSafe_(requests) {
  try {
    return UrlFetchApp.fetchAll(requests).map((r) => ({ code: r.getResponseCode() }));
  } catch (err) {
    return requests.map((req) => {
      try {
        const options = Object.assign({}, req);
        delete options.url;
        return { code: UrlFetchApp.fetch(req.url, options).getResponseCode() };
      } catch (e) {
        return { error: true };
      }
    });
  }
}

/** 404/410/5xx o sin conexión → roto. 401/403/429… suelen ser bloqueos a robots: se dan por buenos. */
function classify_(outcome) {
  if (outcome.error) return { linkStatus: 'broken', linkError: 'No se pudo conectar' };
  const code = outcome.code;
  if (code === 404 || code === 410 || code >= 500) return { linkStatus: 'broken', linkError: 'HTTP ' + code };
  return { linkStatus: 'ok', linkError: '' };
}

/** Revisa los links que no se han comprobado en la última semana (con límite de tiempo). */
function checkLinks() {
  const started = Date.now();
  const cutoff = new Date(Date.now() - LINK_CHECK.everyDays * DAY_MS).toISOString();
  const pending = Repo.all('resources')
    .filter((r) => !r.deletedAt && (!r.linkCheckedAt || r.linkCheckedAt < cutoff))
    .sort((a, b) => (a.linkCheckedAt || '').localeCompare(b.linkCheckedAt || ''));

  let checked = 0;
  for (let i = 0; i < pending.length; i += LINK_CHECK.batchSize) {
    if (Date.now() - started > LINK_CHECK.timeBudgetMs) break;
    const batch = pending.slice(i, i + LINK_CHECK.batchSize);
    const results = Links.checkMany(batch.map((r) => r.url));
    const byId = {};
    batch.forEach((r, j) => (byId[r.id] = { url: r.url, result: results[j] }));
    withLock_(() =>
      Repo.updateWhere(
        'resources',
        // Si el usuario cambió la URL mientras tanto, se descarta el resultado.
        (r) => byId[r.id] && byId[r.id].url === r.url,
        (r) => byId[r.id].result,
        { touch: false }
      )
    );
    checked += batch.length;
  }
  Logger.log('Links comprobados: ' + checked + ' de ' + pending.length);
  return checked;
}

/* ------------------------------------------------------------------ */
/* Importación masiva                                                   */
/* ------------------------------------------------------------------ */

const Import = {
  /**
   * payload: {
   *   collections: [{ ref, name, description?, color?, categories: [{ ref, name }] }],
   *   categories:  [{ ref, name, collectionId }]   (en colecciones existentes)
   *   resources:   [{ title, url, ..., collectionRef? | collectionId?, categoryRef? | categoryId? }]
   * }
   * `ref` son ids temporales del cliente para enlazar recursos con colecciones nuevas.
   */
  bulk(p) {
    const inCollections = Array.isArray(p.collections) ? p.collections.slice(0, 500) : [];
    const inResources = Array.isArray(p.resources) ? p.resources : [];
    if (inResources.length > LIMITS.importMax) throw appError_('VALIDATION', 'Máximo ' + LIMITS.importMax + ' recursos por importación');

    const refs = {};
    const existing = Repo.all('collections');
    let order = nextOrder_(existing);
    const collections = [];
    const categories = [];

    inCollections.forEach((c) => {
      const data = Validate.collection(c, true);
      data.order = order++;
      const entity = Repo.prepare('collections', data);
      collections.push(entity);
      refs['c:' + c.ref] = entity.id;
      (Array.isArray(c.categories) ? c.categories : []).forEach((cat, i) => {
        const catEntity = Repo.prepare('categories', { collectionId: entity.id, name: requiredText_(cat.name, LIMITS.name, 'name'), order: i + 1 });
        categories.push(catEntity);
        refs['k:' + cat.ref] = catEntity.id;
      });
    });

    const activeCollections = {};
    existing.forEach((c) => !c.deletedAt && (activeCollections[c.id] = true));

    // Categorías nuevas dentro de colecciones que ya existen.
    const allCategories = Repo.all('categories');
    (Array.isArray(p.categories) ? p.categories.slice(0, 1000) : []).forEach((cat) => {
      const collectionId = text_(cat.collectionId, LIMITS.short);
      if (!activeCollections[collectionId]) return;
      const siblings = allCategories.concat(categories).filter((c) => c.collectionId === collectionId);
      const catEntity = Repo.prepare('categories', { collectionId: collectionId, name: requiredText_(cat.name, LIMITS.name, 'name'), order: nextOrder_(siblings) });
      categories.push(catEntity);
      refs['k:' + cat.ref] = catEntity.id;
    });

    const resources = [];
    let skipped = 0;
    inResources.forEach((r) => {
      let data;
      try {
        data = Validate.resource(r, true);
      } catch (err) {
        skipped++;
        return;
      }
      data.collectionId = refs['c:' + r.collectionRef] || (activeCollections[data.collectionId] ? data.collectionId : '');
      data.categoryId = data.collectionId ? refs['k:' + r.categoryRef] || data.categoryId : '';
      data.visits = Math.max(0, Number(r.visits) || 0);
      data.lastVisitedAt = isoOrEmpty_(r.lastVisitedAt);
      resources.push(Repo.prepare('resources', data, isoOrEmpty_(r.createdAt)));
    });

    Repo.insertMany('collections', collections);
    Repo.insertMany('categories', categories);
    Repo.insertMany('resources', resources);
    return { collections: collections, categories: categories, resources: resources, skipped: skipped };
  },
};

function isoOrEmpty_(value) {
  const d = new Date(value);
  return value && !isNaN(d.getTime()) ? d.toISOString() : '';
}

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
    if (isNew || 'image' in p) out.image = optionalUrl_(p.image);
    if (out.collectionId === '') out.categoryId = '';
    return out;
  },

  collection(p, isNew) {
    const out = {};
    if (isNew || 'name' in p) out.name = requiredText_(p.name, LIMITS.name, 'name');
    if (isNew || 'description' in p) out.description = text_(p.description, LIMITS.description);
    if (isNew || 'color' in p) out.color = color_(p.color);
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

function optionalUrl_(value) {
  const v = text_(value, LIMITS.url);
  return v && /^https?:\/\/[^\s]+$/i.test(v) ? v : '';
}

/** Un id de la paleta (letras) o un color personalizado #rrggbb. */
function color_(value) {
  const v = text_(value, LIMITS.short);
  return /^[a-z]{2,20}$/.test(v) || /^#[0-9a-f]{6}$/i.test(v) ? v : 'slate';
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

  get(key, id) {
    const rowIndex = this.findRow(key, id);
    if (!rowIndex) return null;
    return toEntity_(key, getSheet_(key).getRange(rowIndex, 1, 1, headers_(key).length).getValues()[0]);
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

  /** Crea la entidad (id y fechas) sin escribirla. */
  prepare(key, data, createdAt) {
    const now = new Date().toISOString();
    const entity = Object.assign({}, data, { id: Utilities.getUuid(), createdAt: createdAt || now, updatedAt: now });
    return toEntity_(key, headers_(key).map((h) => toCell_(entity[h])));
  },

  insert(key, data) {
    const entity = this.prepare(key, data);
    this.insertMany(key, [entity]);
    return entity;
  },

  /** Escribe varias entidades ya preparadas en una sola operación. */
  insertMany(key, entities) {
    if (!entities.length) return;
    const sheet = getSheet_(key);
    const headers = headers_(key);
    const rows = entities.map((e) => headers.map((h) => toCell_(e[h])));
    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, headers.length).setValues(rows);
  },

  /**
   * @param patch objeto o función (actual) => objeto
   * @param options.touch false para no cambiar updatedAt (visitas, papelera…)
   */
  update(key, id, patch, options) {
    const rowIndex = this.findRow(key, id);
    if (!rowIndex) throw appError_('NOT_FOUND', 'Registro no encontrado');
    const sheet = getSheet_(key);
    const headers = headers_(key);
    const range = sheet.getRange(rowIndex, 1, 1, headers.length);
    const current = toEntity_(key, range.getValues()[0]);
    const changes = typeof patch === 'function' ? patch(current) : patch;
    const stamp = options && options.touch === false ? {} : { updatedAt: new Date().toISOString() };
    const next = Object.assign({}, current, changes, stamp, { id: id });
    const row = headers.map((h) => toCell_(next[h]));
    range.setValues([row]);
    return toEntity_(key, row);
  },

  /** Actualiza en bloque (una sola lectura y una sola escritura). patch: objeto o función (entidad) => objeto. */
  updateWhere(key, predicate, patch, options) {
    const sheet = getSheet_(key);
    const headers = headers_(key);
    const last = sheet.getLastRow();
    if (last < 2) return 0;
    const range = sheet.getRange(2, 1, last - 1, headers.length);
    const now = new Date().toISOString();
    const touch = !(options && options.touch === false);
    let changed = 0;
    const rows = range.getValues().map((row) => {
      if (row[0] === '') return row;
      const entity = toEntity_(key, row);
      if (!predicate(entity)) return row;
      changed++;
      const changes = typeof patch === 'function' ? patch(entity) : patch;
      const next = Object.assign(entity, changes, touch ? { updatedAt: now } : {});
      return headers.map((h) => toCell_(next[h]));
    });
    if (changed) range.setValues(rows);
    return changed;
  },

  /** Elimina filas que cumplan el predicado reescribiendo la tabla de una vez. */
  removeWhere(key, predicate) {
    const sheet = getSheet_(key);
    const headers = headers_(key);
    const last = sheet.getLastRow();
    if (last < 2) return 0;
    const range = sheet.getRange(2, 1, last - 1, headers.length);
    const rows = range.getValues();
    const kept = rows.filter((row) => row[0] !== '' && !predicate(toEntity_(key, row)));
    const removed = rows.filter((row) => row[0] !== '').length - kept.length;
    if (!removed) return 0;
    range.clearContent();
    if (kept.length) sheet.getRange(2, 1, kept.length, headers.length).setValues(kept);
    return removed;
  },

  remove(key, id) {
    const rowIndex = this.findRow(key, id);
    if (!rowIndex) throw appError_('NOT_FOUND', 'Registro no encontrado');
    getSheet_(key).deleteRow(rowIndex);
    return { id: id };
  },
};

/* ------------------------------------------------------------------ */
/* Utilidades de hoja                                                   */
/* ------------------------------------------------------------------ */

const SHEETS_READY_ = {};

function headers_(key) {
  return Object.keys(SCHEMA[key].fields);
}

function getSheet_(key) {
  const def = SCHEMA[key];
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(def.sheet);
  if (!sheet) sheet = createSheet_(ss, key);
  else if (!SHEETS_READY_[key]) ensureColumns_(sheet, key);
  SHEETS_READY_[key] = true;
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

/** Migración: añade al final las columnas nuevas del esquema que falten en la hoja. */
function ensureColumns_(sheet, key) {
  const headers = headers_(key);
  const current = sheet.getLastColumn();
  if (current >= headers.length) return;
  const missing = headers.slice(current);
  if (sheet.getMaxColumns() < headers.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
  sheet.getRange(1, current + 1, sheet.getMaxRows(), missing.length).setNumberFormat('@');
  sheet.getRange(1, current + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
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

function hash_(text) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, text));
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------------------------------------------ */
/* Tareas programadas                                                   */
/* ------------------------------------------------------------------ */

/** Se ejecuta una vez al día: vacía la papelera caducada y revisa links. */
function dailyMaintenance() {
  const purged = withLock_(() => Trash.purgeExpired());
  Logger.log('Papelera: eliminados ' + JSON.stringify(purged));
  checkLinks();
}

/** (Re)instala el disparador diario. Lo llama setup(). */
function installTriggers() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'dailyMaintenance')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailyMaintenance').timeBased().everyDays(1).atHour(3).create();
}

/* ------------------------------------------------------------------ */
/* Configuración inicial: ejecutar desde el editor                      */
/* ------------------------------------------------------------------ */

/**
 * Crea (o actualiza) las hojas, instala la tarea diaria y genera un token si no existe.
 * Es seguro ejecutarla de nuevo tras actualizar el código.
 * Ver el token en: Ejecuciones → registro, o en Configuración del proyecto → Propiedades del script.
 */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SCHEMA).forEach((key) => getSheet_(key));
  const defaultSheet = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1) ss.deleteSheet(defaultSheet);

  installTriggers();

  const props = PropertiesService.getScriptProperties();
  let token = props.getProperty('API_TOKEN');
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('API_TOKEN', token);
  }
  Logger.log('Hojas listas y tarea diaria instalada. Tu token de acceso es: ' + token);
}

/** Genera un token nuevo (invalida el anterior). */
function rotateToken() {
  PropertiesService.getScriptProperties().deleteProperty('API_TOKEN');
  setup();
}

/**
 * Diagnóstico: ejecútala desde el editor para ver en el registro qué devuelve
 * la lectura de metadatos (y, si falla, el motivo exacto).
 */
function testMeta() {
  const url = 'https://github.com';
  try {
    Logger.log('Respuesta HTTP: ' + UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getResponseCode());
    Logger.log('Metadatos: ' + JSON.stringify(Meta.fetch(url)));
  } catch (err) {
    Logger.log('Error: ' + (err && err.message ? err.message : err));
  }
}

/** Desbloquea el acceso si se superó el límite de intentos. */
function resetLockout() {
  CacheService.getScriptCache().remove('auth_failures');
}
