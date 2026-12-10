/**
 * Arrastrar y soltar con Pointer Events (ratón, táctil y lápiz).
 *
 * Marcado declarativo (las vistas solo describen):
 *  - [data-drag="tipo"][data-id]  elemento arrastrable; se arrastra desde su [data-drag-handle].
 *  - [data-sort-container="tipo"] sus hijos directos de ese tipo se reordenan en vivo.
 *  - [data-drop="tipo"]           zona que acepta elementos de ese tipo soltados encima.
 *
 * Teclado: con el foco en un asa, ↑/↓ mueve el elemento dentro de su lista.
 */
const THRESHOLD = 6; // px antes de considerar que empieza el arrastre (permite clics normales)
const EDGE = 64; // px del borde donde se activa el auto-scroll
const LABEL_SELECTOR = '.nav-link__label, .group__title, .resource-card__title, .resource-row__title';

export function initDragAndDrop({ onSort, onDrop }) {
  let pending = null;
  let drag = null;
  let suppressClickUntil = 0;
  let pointer = { x: 0, y: 0 };
  let scrollFrame = 0;

  const itemsOf = (container, kind) => [...container.children].filter((el) => el.dataset.drag === kind);
  const idsOf = (container, kind) => itemsOf(container, kind).map((el) => el.dataset.id);

  function createGhost(item) {
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    // Solo el icono propio del elemento (una categoría contiene favicons de sus recursos).
    const icon = item.dataset.drag === 'resource' ? item.querySelector('.favicon') : item.querySelector(':scope > .dot');
    if (icon) ghost.append(icon.cloneNode(true));
    const label = document.createElement('span');
    label.textContent = item.querySelector(LABEL_SELECTOR)?.textContent.trim() || '';
    ghost.append(label);
    document.body.append(ghost);
    return ghost;
  }

  function start() {
    const { item, kind } = pending;
    const container = item.parentElement?.closest(`[data-sort-container="${kind}"]`) === item.parentElement ? item.parentElement : null;
    drag = {
      item,
      kind,
      id: item.dataset.id,
      container,
      originalOrder: container ? idsOf(container, kind) : null,
      originalNext: item.nextSibling,
      ghost: createGhost(item),
      zone: null,
    };
    item.classList.add('is-dragging');
    container?.classList.add('is-sorting');
    document.body.classList.add('is-dnd', `is-dnd-${kind}`);
    scrollLoop();
  }

  function moveGhost() {
    drag.ghost.style.transform = `translate(${pointer.x + 12}px, ${pointer.y + 12}px)`;
  }

  function updateSort() {
    const { container, item, kind } = drag;
    const siblings = itemsOf(container, kind).filter((el) => el !== item);
    const before = siblings.find((el) => {
      const rect = el.getBoundingClientRect();
      return pointer.y < rect.top + rect.height / 2;
    });
    if (before) {
      if (item.nextElementSibling !== before) container.insertBefore(item, before);
    } else {
      const last = siblings[siblings.length - 1];
      if (last && last.nextElementSibling !== item) last.after(item);
    }
  }

  function updateZone() {
    const el = document.elementFromPoint(pointer.x, pointer.y);
    const zone = el?.closest('[data-drop]');
    const accepts = zone && zone.dataset.drop.split(' ').includes(drag.kind) && !drag.item.contains(zone) ? zone : null;
    if (accepts === drag.zone) return;
    drag.zone?.classList.remove('is-drop-target');
    accepts?.classList.add('is-drop-target');
    drag.zone = accepts;
  }

  function update() {
    moveGhost();
    if (drag.container) updateSort();
    else updateZone();
  }

  /** Desplaza la página (o la barra lateral) cuando el puntero se acerca a un borde. */
  function scrollLoop() {
    cancelAnimationFrame(scrollFrame);
    const tick = () => {
      if (!drag) return;
      const scroller = drag.container?.closest('.sidebar') || null;
      const box = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
      let delta = 0;
      if (pointer.y < box.top + EDGE) delta = -Math.ceil((box.top + EDGE - pointer.y) / 4);
      else if (pointer.y > box.bottom - EDGE) delta = Math.ceil((pointer.y - (box.bottom - EDGE)) / 4);
      if (delta) {
        if (scroller) scroller.scrollTop += delta;
        else window.scrollBy(0, delta);
        update();
      }
      scrollFrame = requestAnimationFrame(tick);
    };
    scrollFrame = requestAnimationFrame(tick);
  }

  function finish(commit) {
    cancelAnimationFrame(scrollFrame);
    const current = drag;
    drag = null;
    pending = null;
    if (!current) return;

    current.ghost.remove();
    current.item.classList.remove('is-dragging');
    current.container?.classList.remove('is-sorting');
    current.zone?.classList.remove('is-drop-target');
    document.body.classList.remove('is-dnd', `is-dnd-${current.kind}`);
    suppressClickUntil = Date.now() + 400;

    if (current.container) {
      const ids = idsOf(current.container, current.kind);
      const changed = ids.join() !== current.originalOrder.join();
      if (commit && changed) onSort({ kind: current.kind, ids, container: current.container });
      else if (changed) current.container.insertBefore(current.item, current.originalNext);
    } else if (commit && current.zone) {
      onDrop({ kind: current.kind, id: current.id, target: { ...current.zone.dataset } });
    }
  }

  document.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag) return;
    const handle = event.target.closest('[data-drag-handle]');
    const item = handle?.closest('[data-drag]');
    if (!item || document.querySelector('dialog[open]')) return;
    pending = { item, kind: item.dataset.drag, x: event.clientX, y: event.clientY };
    // Evita la selección de texto y el arrastre nativo de enlaces e imágenes.
    if (event.pointerType === 'mouse') event.preventDefault();
  });

  document.addEventListener(
    'pointermove',
    (event) => {
      if (!pending) return;
      pointer = { x: event.clientX, y: event.clientY };
      if (!drag) {
        if (Math.hypot(pointer.x - pending.x, pointer.y - pending.y) < THRESHOLD) return;
        start();
      }
      event.preventDefault();
      update();
    },
    { passive: false }
  );

  document.addEventListener('pointerup', () => (drag ? finish(true) : (pending = null)));
  document.addEventListener('pointercancel', () => finish(false));
  window.addEventListener('blur', () => finish(false));
  document.addEventListener('dragstart', (event) => pending && event.preventDefault());

  // Tras arrastrar, el "clic" final no debe navegar ni activar botones.
  document.addEventListener(
    'click',
    (event) => {
      if (Date.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopPropagation();
        suppressClickUntil = 0;
      }
    },
    true
  );

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && drag) {
      event.preventDefault();
      event.stopPropagation();
      finish(false);
      return;
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    const handle = event.target.closest?.('[data-drag-handle]');
    const item = handle?.closest('[data-drag]');
    const container = item?.parentElement;
    if (!container?.matches(`[data-sort-container="${item.dataset.drag}"]`)) return;
    event.preventDefault();
    const ids = idsOf(container, item.dataset.drag);
    const index = ids.indexOf(item.dataset.id);
    const target = index + (event.key === 'ArrowUp' ? -1 : 1);
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    onSort({ kind: item.dataset.drag, ids, container, refocus: item.dataset.id });
  });
}
