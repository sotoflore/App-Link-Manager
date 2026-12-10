/**
 * Paginación. La página vive en la URL (?page=2) junto con los filtros:
 * es enlazable, sobrevive a recargas y funciona con atrás/adelante.
 */
import { html } from '../utils/dom.js';
import { icon } from './icons.js';

export const PAGE_SIZE = 10;

/**
 * Recorta una lista a la página pedida (se ajusta al rango válido).
 * @returns {{ items: Array, page: number, pages: number, total: number, start: number, end: number }}
 */
export function paginate(list, requestedPage, size = PAGE_SIZE) {
  const total = list.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(Math.max(1, Number.parseInt(requestedPage, 10) || 1), pages);
  const startIndex = (page - 1) * size;
  return {
    items: list.slice(startIndex, startIndex + size),
    page,
    pages,
    total,
    start: total ? startIndex + 1 : 0,
    end: Math.min(startIndex + size, total),
  };
}

/** Enlace a una página conservando el resto de parámetros (filtros, categoría…). */
export function pageHref(path, query, page) {
  const params = new URLSearchParams(query);
  if (page > 1) params.set('page', String(page));
  else params.delete('page');
  const search = params.toString();
  return `#${path}${search ? `?${search}` : ''}`;
}

/** Números visibles: 1 … 4 5 6 … 12 */
function pageNumbers(page, pages) {
  const wanted = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const sorted = [...wanted].sort((a, b) => a - b);
  const out = [];
  sorted.forEach((n, i) => {
    if (i && n - sorted[i - 1] > 1) out.push(n - sorted[i - 1] === 2 ? n - 1 : null);
    out.push(n);
  });
  return out;
}

/**
 * Controles de paginación. No muestra nada si todo cabe en una página.
 * @param {ReturnType<typeof paginate>} info
 * @param {{ path: string, query: object }} route ruta actual (sin '#') y sus parámetros
 */
export function pagination(info, { path, query }) {
  if (info.pages <= 1) return '';
  const { page, pages } = info;
  const link = (n, content, label, extra = '') =>
    html`<a class="pagination__btn ${extra}" href="${pageHref(path, query, n)}" aria-label="${label}">${content}</a>`;
  const disabled = (content, label) => html`<span class="pagination__btn is-disabled" aria-disabled="true" aria-label="${label}">${content}</span>`;

  return html`
    <nav class="pagination" aria-label="Paginación">
      <p class="pagination__info">Mostrando ${info.start}–${info.end} de ${info.total}</p>
      <div class="pagination__pages">
        ${page > 1 ? link(page - 1, icon('arrowLeft', 'sm'), 'Página anterior') : disabled(icon('arrowLeft', 'sm'), 'Página anterior')}
        ${pageNumbers(page, pages).map((n) =>
          n === null
            ? html`<span class="pagination__gap" aria-hidden="true">…</span>`
            : n === page
              ? html`<span class="pagination__btn is-current" aria-current="page" aria-label="Página ${n}">${n}</span>`
              : link(n, n, `Página ${n}`)
        )}
        ${page < pages ? link(page + 1, icon('arrowRight', 'sm'), 'Página siguiente') : disabled(icon('arrowRight', 'sm'), 'Página siguiente')}
      </div>
    </nav>
  `;
}
