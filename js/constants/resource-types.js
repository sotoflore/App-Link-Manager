/**
 * Catálogo de tipos de recurso agrupados por familia.
 * `group` determina el color del badge (learn | dev | design | other).
 * `match` permite sugerir el tipo automáticamente a partir de la URL.
 */

export const TYPE_GROUPS = [
  { id: 'learn', label: 'Aprendizaje' },
  { id: 'dev', label: 'Desarrollo' },
  { id: 'design', label: 'Diseño' },
  { id: 'other', label: 'Otros' },
];

export const RESOURCE_TYPES = [
  // Aprendizaje
  { id: 'video', label: 'Video', group: 'learn', match: /youtube\.com|youtu\.be|vimeo\.com|twitch\.tv/ },
  { id: 'course', label: 'Curso', group: 'learn', match: /udemy|coursera|platzi|edx\.org|domestika|frontendmasters|egghead|codecademy/ },
  { id: 'tutorial', label: 'Tutorial', group: 'learn', match: /freecodecamp|w3schools|tutorial/ },
  { id: 'docs', label: 'Documentación', group: 'learn', match: /^docs\.|developer\.mozilla|devdocs|\/docs?\b|readthedocs/ },
  { id: 'article', label: 'Artículo', group: 'learn', match: /medium\.com|dev\.to|hashnode|css-tricks|smashingmagazine/ },
  { id: 'blog', label: 'Blog', group: 'learn', match: /blog|substack|wordpress/ },
  { id: 'book', label: 'Libro', group: 'learn', match: /oreilly|leanpub|goodreads/ },
  { id: 'podcast', label: 'Podcast', group: 'learn', match: /spotify\.com\/(show|episode)|podcasts\.apple|ivoox/ },
  { id: 'cheatsheet', label: 'Cheatsheet', group: 'learn', match: /cheatsheet|devhints|quickref/ },

  // Desarrollo
  { id: 'repo', label: 'Repositorio', group: 'dev', match: /github\.com|gitlab\.com|bitbucket\.org/ },
  { id: 'library', label: 'Librería / Framework', group: 'dev', match: /npmjs\.com|pypi\.org|packagist|crates\.io/ },
  { id: 'components', label: 'Componentes UI', group: 'dev', match: /ui\.shadcn|ui\.aceternity|magicui|daisyui|flowbite|headlessui|radix-ui|mui\.com|uiverse|storybook/ },
  { id: 'tool', label: 'Herramienta', group: 'dev', match: /vercel\.app|netlify\.app|tool/ },
  { id: 'cli', label: 'CLI / Terminal', group: 'dev', match: null },
  { id: 'api', label: 'API', group: 'dev', match: /rapidapi|postman\.com|swagger|\bapi\./ },
  { id: 'snippet', label: 'Snippet', group: 'dev', match: /gist\.github|codepen\.io|codesandbox|stackblitz|jsfiddle/ },
  { id: 'template', label: 'Plantilla / Starter', group: 'dev', match: /template|starter|boilerplate/ },

  // Diseño
  { id: 'design', label: 'Diseño', group: 'design', match: /figma\.com|penpot|framer\.com/ },
  { id: 'inspiration', label: 'Inspiración', group: 'design', match: /dribbble|behance|awwwards|mobbin|pinterest|land-book|godly/ },
  { id: 'diagram', label: 'Diagrama', group: 'design', match: /excalidraw|draw\.io|diagrams\.net|miro\.com|whimsical|mermaid|lucid/ },
  { id: 'icons', label: 'Iconos', group: 'design', match: /lucide|heroicons|iconify|flaticon|fontawesome|phosphoricons|tabler-icons/ },
  { id: 'fonts', label: 'Tipografías', group: 'design', match: /fonts\.google|fontshare|dafont|typewolf/ },
  { id: 'colors', label: 'Colores', group: 'design', match: /coolors|colorhunt|uicolors|realtimecolors/ },
  { id: 'illustrations', label: 'Ilustraciones / Imágenes', group: 'design', match: /undraw|unsplash|pexels|storyset|freepik/ },

  // Otros
  { id: 'community', label: 'Comunidad', group: 'other', match: /discord|reddit\.com|stackoverflow|slack\.com/ },
  { id: 'newsletter', label: 'Newsletter', group: 'other', match: /newsletter/ },
  { id: 'other', label: 'Otro', group: 'other', match: null },
];

const TYPE_MAP = new Map(RESOURCE_TYPES.map((t) => [t.id, t]));
const FALLBACK = TYPE_MAP.get('other');

export const getType = (id) => TYPE_MAP.get(id) || FALLBACK;

export function detectTypeFromUrl(url) {
  const value = String(url || '').toLowerCase();
  if (!value) return null;
  let host = value;
  try {
    const parsed = new URL(value);
    host = parsed.hostname + parsed.pathname;
  } catch {
    /* usa el valor crudo */
  }
  return RESOURCE_TYPES.find((t) => t.match && t.match.test(host))?.id || null;
}

/** Tipos agrupados, listos para <optgroup>. */
export const TYPES_BY_GROUP = TYPE_GROUPS.map((g) => ({
  ...g,
  types: RESOURCE_TYPES.filter((t) => t.group === g.id),
}));
