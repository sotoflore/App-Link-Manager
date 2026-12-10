/**
 * Tonos disponibles para colecciones (mapean a tokens --tone-* de tokens.css,
 * que tienen variante clara y oscura). Además se admite un color
 * personalizado en formato #rrggbb.
 */
export const COLLECTION_COLORS = [
  // Neutros
  { id: 'slate', label: 'Gris pizarra' },
  { id: 'gray', label: 'Gris' },
  { id: 'stone', label: 'Piedra' },
  { id: 'charcoal', label: 'Grafito' },
  { id: 'sand', label: 'Arena' },
  { id: 'brown', label: 'Marrón' },
  // Cálidos
  { id: 'red', label: 'Rojo' },
  { id: 'maroon', label: 'Granate' },
  { id: 'rose', label: 'Frambuesa' },
  { id: 'coral', label: 'Coral' },
  { id: 'orange', label: 'Naranja' },
  { id: 'amber', label: 'Ámbar' },
  { id: 'gold', label: 'Dorado' },
  { id: 'yellow', label: 'Amarillo' },
  // Verdes
  { id: 'lime', label: 'Lima' },
  { id: 'olive', label: 'Oliva' },
  { id: 'green', label: 'Verde' },
  { id: 'forest', label: 'Bosque' },
  { id: 'emerald', label: 'Esmeralda' },
  { id: 'teal', label: 'Turquesa' },
  // Azules
  { id: 'cyan', label: 'Cian' },
  { id: 'sky', label: 'Cielo' },
  { id: 'blue', label: 'Azul' },
  { id: 'steel', label: 'Acero' },
  { id: 'navy', label: 'Marino' },
  { id: 'indigo', label: 'Índigo' },
  { id: 'midnight', label: 'Medianoche' },
  // Violetas y rosas
  { id: 'violet', label: 'Violeta' },
  { id: 'lavender', label: 'Lavanda' },
  { id: 'purple', label: 'Púrpura' },
  { id: 'plum', label: 'Ciruela' },
  { id: 'fuchsia', label: 'Fucsia' },
  { id: 'pink', label: 'Rosa' },
];

const IDS = new Set(COLLECTION_COLORS.map((c) => c.id));
const HEX = /^#[0-9a-f]{6}$/i;

export const isCustomColor = (color) => HEX.test(String(color || ''));

/** Devuelve un valor CSS seguro para la variable --tone. */
export const toneVar = (color) => {
  if (isCustomColor(color)) return color;
  return `var(--tone-${IDS.has(color) ? color : 'slate'})`;
};
