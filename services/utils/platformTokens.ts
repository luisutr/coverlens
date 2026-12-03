import { canonicalizePlatform } from './platformUtils';

const SPLIT_RE = /[,;]/;

/**
 * Parte una cadena de plataforma Playnite/IGDB (posibles listas separadas por coma o ;)
 * y devuelve nombres canónicos únicos.
 */
export function expandPlatformVariants(raw: string): string[] {
  if (!raw?.trim()) return [];
  const parts = raw
    .split(SPLIT_RE)
    .map((s) => s.trim())
    .filter(Boolean);
  const out = new Set<string>();
  for (const p of parts) {
    const c = canonicalizePlatform(p);
    if (c && c !== 'Plataforma desconocida') out.add(c);
  }
  return Array.from(out);
}

/**
 * Comparador alfabético insensible a mayúsculas/acentos y con orden numérico natural
 * (p. ej. "PlayStation", "PlayStation 2", ..., "PlayStation 5"), compatible con Hermes (iOS/Android)
 * donde `String.prototype.localeCompare` con opciones puede no ordenar o ignorar `sensitivity`.
 */
function normalizePlatformSortKey(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\d+/g, (m) => m.padStart(6, '0'));
}

export function comparePlatformsAlpha(a: string, b: string): number {
  const ka = normalizePlatformSortKey(a);
  const kb = normalizePlatformSortKey(b);
  if (ka < kb) return -1;
  if (ka > kb) return 1;
  return 0;
}

/** Lista ordenada de plataformas canónicas presentes en el catálogo (para desplegable). */
export function uniqueCanonicalPlatforms(games: { platform: string }[]): string[] {
  const set = new Set<string>();
  for (const g of games) {
    for (const v of expandPlatformVariants(g.platform)) {
      set.add(v);
    }
  }
  return Array.from(set).sort(comparePlatformsAlpha);
}

/** Filtro: el juego coincide si alguna de sus plataformas canónicas es `filter`. */
export function gameMatchesPlatformFilter(gamePlatform: string, filter: string | null): boolean {
  const f = filter?.trim();
  if (!f) return true;
  return expandPlatformVariants(gamePlatform).includes(f);
}

/** Normaliza texto guardado en BD: trocea, canoniza cada parte, deduplica, reune. */
export function normalizePlatformFieldForStorage(raw: string): string {
  const parts = raw
    .split(SPLIT_RE)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return raw.trim();
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const p of parts) {
    const c = canonicalizePlatform(p);
    if (!seen.has(c)) {
      seen.add(c);
      ordered.push(c);
    }
  }
  return ordered.join(', ');
}
