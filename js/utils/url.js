/**
 * Forma canónica de una URL para detectar duplicados: ignora el protocolo,
 * "www.", la barra final, el fragmento vacío, los parámetros de seguimiento
 * (utm_*, fbclid, gclid…) y el orden de los parámetros.
 */
const TRACKING_PARAM = /^(utm_\w+|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|igshid|si|ref_src)$/i;

export function canonicalUrl(value) {
  let url;
  try {
    url = new URL(String(value || '').trim());
  } catch {
    return String(value || '').trim().toLowerCase();
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const port = url.port && url.port !== '80' && url.port !== '443' ? `:${url.port}` : '';
  const path = url.pathname.replace(/\/+$/, '');
  const params = [...url.searchParams.entries()]
    .filter(([key]) => !TRACKING_PARAM.test(key))
    .sort(([a], [b]) => a.localeCompare(b));
  const search = params.length ? `?${new URLSearchParams(params)}` : '';
  const hash = url.hash.length > 1 ? url.hash : '';
  return `${host}${port}${path}${search}${hash}`;
}

/**
 * Busca un recurso con la misma URL canónica.
 * @param {Array} resources lista donde buscar (activos y/o papelera)
 * @param {string} url
 * @param {string} [excludeId] id del recurso que se está editando
 */
export function findDuplicate(resources, url, excludeId = '') {
  if (!url) return null;
  const key = canonicalUrl(url);
  return resources.find((r) => r.id !== excludeId && canonicalUrl(r.url) === key) || null;
}
