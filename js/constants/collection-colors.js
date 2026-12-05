/** Tonos disponibles para colecciones (mapean a tokens --tone-*). */
export const COLLECTION_COLORS = [
  { id: 'slate', label: 'Gris' },
  { id: 'red', label: 'Rojo' },
  { id: 'orange', label: 'Naranja' },
  { id: 'amber', label: 'Ámbar' },
  { id: 'green', label: 'Verde' },
  { id: 'teal', label: 'Turquesa' },
  { id: 'blue', label: 'Azul' },
  { id: 'indigo', label: 'Índigo' },
  { id: 'violet', label: 'Violeta' },
  { id: 'pink', label: 'Rosa' },
];

const IDS = new Set(COLLECTION_COLORS.map((c) => c.id));

/** Devuelve un valor CSS seguro para la variable --tone. */
export const toneVar = (color) => `var(--tone-${IDS.has(color) ? color : 'slate'})`;
