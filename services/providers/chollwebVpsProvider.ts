/**
 * Proveedor VPS covers.cholloweb.es
 *
 * API estática + browse:
 *   GET /games/platforms.json              → listado de plataformas
 *   GET /api/browse.php?q=...&platform=... → búsqueda paginada (sort=relevance)
 *   GET /api/search.php?barcode=...        → búsqueda por EAN/UPC (O(1))
 *   GET /games/{platformSlug}/{slug}.json  → ficha completa
 *
 * Portadas propias en: https://covers.cholloweb.es/covers/{platform}/{slug}.jpg|webp
 *
 * REGLA DE IDENTIDAD (anti falsos positivos):
 *   - Un resultado solo se acepta si coincide por BARCODE o por TÍTULO + MISMA PLATAFORMA.
 *   - Si se conoce la plataforma (hint), cualquier resultado de otra plataforma se descarta,
 *     incluido un hit por barcode (colisión de índice).
 *   - Si no hay coincidencia segura → null (la app no escribe nada).
 */

import { MetadataResult, ResolveInput } from './types';
import { logBarcodeScan } from '../debug/barcodeScanLog';
import { canonicalizePlatform } from '../utils/platformUtils';
import { getGtinLookupVariants } from '../utils/barcodeValidation';
import { barcodeToTitle, getBarcodeVariants } from '../utils/barcodeToTitle';
import { isUnknownPlatform } from '../utils/metadataCompleteness';

const BASE_URL = 'https://covers.cholloweb.es';

/** Similitud mínima de título para aceptar un resultado de browse. */
export const VPS_MIN_TITLE_SIMILARITY = 0.6;

// ── Mapeo plataforma canónica → slug del VPS ──────────────────────────────────

const CANONICAL_TO_VPS_SLUG: Record<string, string> = {
  'PlayStation 5': 'ps5',
  'PlayStation 4': 'ps4',
  'PlayStation 3': 'ps3',
  'PlayStation 2': 'ps2',
  PlayStation: 'psx',
  PSP: 'psp',
  'PS Vita': 'psvita',
  Switch: 'switch',
  'Switch 2': 'switch2',
  'Wii U': 'wiiu',
  Wii: 'wii',
  'Nintendo 3DS': '3ds',
  'Nintendo DS': 'nds',
  'Game Boy Advance': 'gba',
  'Game Boy Color': 'gbc',
  'Game Boy': 'gb',
  GameCube: 'gc',
  'Nintendo 64': 'n64',
  SNES: 'snes',
  NES: 'nes',
  'Xbox Series X': 'xbsx',
  'Xbox One': 'xboxone',
  'Xbox 360': 'x360',
  Xbox: 'xbox',
  'Mega Drive': 'md',
  Saturn: 'saturn',
  Dreamcast: 'dc',
  'Master System': 'sms',
  'Game Gear': 'gg',
  PC: 'pc',
};

export function canonicalToVpsSlug(platform: string): string | null {
  const canonical = canonicalizePlatform(platform);
  return CANONICAL_TO_VPS_SLUG[canonical] ?? null;
}

/** Slug VPS del hint de plataforma, o null si no hay hint usable. */
function hintSlug(platformHint: string | null | undefined): {
  hasHint: boolean;
  slug: string | null;
} {
  const p = platformHint?.trim() ?? '';
  if (!p || isUnknownPlatform(p)) return { hasHint: false, slug: null };
  return { hasHint: true, slug: canonicalToVpsSlug(p) };
}

/**
 * Convierte coverPath del VPS en URL absoluta.
 * El VPS guarda tanto URLs completas ("https://covers.cholloweb.es/covers/...") como rutas
 * relativas ("/covers/..." o "covers/..."). Antes se concatenaba siempre BASE_URL y salían
 * URLs rotas tipo "https://covers.cholloweb.es/https://covers.cholloweb.es/covers/...".
 */
export function absoluteVpsUrl(path: string | null | undefined): string | null {
  const p = path?.trim() ?? '';
  if (!p) return null;
  if (/^https?:\/\//i.test(p)) return p;
  return `${BASE_URL}${p.startsWith('/') ? '' : '/'}${p}`;
}

// ── Tipos de respuesta del VPS ────────────────────────────────────────────────

export type VpsBrowseResult = {
  slug: string;
  title: string;
  platform: string;
  platformSlug: string;
  coverUrl: string | null;
  marketValueEUR: number | null;
  rating: number | null;
  castilianText: boolean;
  castilianVoice: boolean;
  physicalRelease: boolean | null;
};

export type VpsBrowseResponse = {
  query: string | null;
  platform: string | null;
  total: number;
  page: number;
  limit: number;
  pages: number;
  results: VpsBrowseResult[];
};

export type VpsGameDetail = {
  slug: string;
  title: string;
  platform: string;
  platformSlug: string;
  version: string | null;
  barcode: string | null;
  genre: string | null;
  developer: string | null;
  publisher: string | null;
  releaseYear: number | null;
  description: string | null;
  rating: number | null;
  coverPath: string | null;
  coverUrl: string | null;
  marketValue: number | { EUR?: number | null } | null;
  igdbId: number | null;
};

// ── Tipos de respuesta de search.php ─────────────────────────────────────────

type VpsSearchResult = {
  score: number;
  slug: string;
  title: string;
  platform: string;
  platformSlug: string;
  coverPath: string | null;
  jsonUrl: string;
};

type VpsSearchResponse = {
  barcode?: string;
  count: number;
  results: VpsSearchResult[];
};

export function collectVpsBarcodeVariants(barcode: string): string[] {
  const seen = new Set<string>();
  for (const variant of [...getGtinLookupVariants(barcode), ...getBarcodeVariants(barcode)]) {
    const v = variant.trim();
    if (v && !seen.has(v)) seen.add(v);
  }
  return [...seen];
}

// ── Funciones de fetch ────────────────────────────────────────────────────────

export async function searchChollwebVps(
  query: string,
  platformSlug?: string | null,
  limit = 10
): Promise<VpsBrowseResponse | null> {
  try {
    // sort=relevance: el título exacto primero (por defecto el VPS ordena por rating y el
    // juego buscado podía quedar fuera del top N). physicalFormat=all: identificar no depende
    // de la marca físico/digital del catálogo.
    const params = new URLSearchParams({
      q: query,
      limit: String(limit),
      sort: 'relevance',
      physicalFormat: 'all',
    });
    if (platformSlug) params.set('platform', platformSlug);
    const res = await fetch(`${BASE_URL}/api/browse.php?${params}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as VpsBrowseResponse;
  } catch {
    return null;
  }
}

export async function getChollwebVpsDetail(
  platformSlug: string,
  slug: string
): Promise<VpsGameDetail | null> {
  try {
    const res = await fetch(`${BASE_URL}/games/${platformSlug}/${slug}.json`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as VpsGameDetail;
  } catch {
    return null;
  }
}

async function searchChollwebVpsByBarcodeOnce(
  barcode: string
): Promise<VpsSearchResult | null> {
  try {
    const params = new URLSearchParams({ barcode });
    const res = await fetch(`${BASE_URL}/api/search.php?${params}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      logBarcodeScan('vps.search.http_error', { barcode, status: res.status });
      return null;
    }
    const data = (await res.json()) as VpsSearchResponse;
    const hit = data.results?.[0] ?? null;
    logBarcodeScan(hit ? 'vps.search.hit' : 'vps.search.miss', {
      barcode,
      count: data.count ?? 0,
      slug: hit?.slug,
    });
    return hit;
  } catch (error) {
    logBarcodeScan('vps.search.exception', { barcode, error: String(error).slice(0, 80) });
    return null;
  }
}

export async function searchChollwebVpsByBarcode(
  barcode: string
): Promise<VpsSearchResult | null> {
  const variants = collectVpsBarcodeVariants(barcode);
  logBarcodeScan('vps.search.start', { barcode, variants });
  for (const variant of variants) {
    const hit = await searchChollwebVpsByBarcodeOnce(variant);
    if (hit) {
      if (variant !== barcode) {
        logBarcodeScan('vps.search.hit_variant', { scanned: barcode, matched: variant });
      }
      return hit;
    }
  }
  return null;
}

// ── Selección del mejor resultado ─────────────────────────────────────────────

/** Palabras vacías que no deben contar como coincidencia ("of", "the"…). */
const TITLE_STOPWORDS = new Set([
  'the', 'of', 'a', 'an', 'and', 'in', 'on', 'to', 'for',
  'el', 'la', 'los', 'las', 'de', 'del', 'y', 'en', 'un', 'una',
  'le', 'les', 'des', 'du', 'et', 'der', 'die', 'das', 'und',
]);

const ROMAN_TO_ARABIC: Array<[RegExp, string]> = [
  [/\bxvi\b/g, '16'],
  [/\bxv\b/g, '15'],
  [/\bxiv\b/g, '14'],
  [/\bxiii\b/g, '13'],
  [/\bxii\b/g, '12'],
  [/\bxi\b/g, '11'],
  [/\bix\b/g, '9'],
  [/\bviii\b/g, '8'],
  [/\bvii\b/g, '7'],
  [/\bvi\b/g, '6'],
  [/\biv\b/g, '4'],
  [/\biii\b/g, '3'],
  [/\bii\b/g, '2'],
];

export function normalizeTitleForMatch(s: string): string {
  let out = s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  for (const [re, num] of ROMAN_TO_ARABIC) {
    out = out.replace(re, num);
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Similitud 0..1 entre títulos.
 *  - Igual (normalizado)                       → 1
 *  - Uno contiene al otro por palabras enteras → 0.85 (ediciones: "X" vs "X Deluxe Edition")
 *  - Resto: palabras significativas comunes / máx. de palabras significativas
 *    (sin stopwords: "Lords of the Fallen" vs "Echoes of the Fallen" ya no puntúa alto).
 */
export function titleSimilarity(a: string, b: string): number {
  const na = normalizeTitleForMatch(a);
  const nb = normalizeTitleForMatch(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (` ${na} `.includes(` ${nb} `) || ` ${nb} `.includes(` ${na} `)) return 0.85;
  const sig = (s: string) => s.split(' ').filter((w) => w && !TITLE_STOPWORDS.has(w));
  const wa = new Set(sig(na));
  const wb = sig(nb);
  const size = Math.max(wa.size, wb.length);
  if (size === 0) return 0;
  const common = wb.filter((w) => wa.has(w)).length;
  return common / size;
}

function pickBestResult(
  results: VpsBrowseResult[],
  titleHint: string,
  requiredPlatformSlug: string | null
): VpsBrowseResult | null {
  const candidates = requiredPlatformSlug
    ? results.filter((r) => r.platformSlug === requiredPlatformSlug)
    : results;
  if (!candidates.length) return null;
  const scored = candidates.map((r, i) => ({
    r,
    i,
    score: titleSimilarity(r.title, titleHint),
  }));
  // A igualdad de similitud se respeta el orden del servidor (relevancia).
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  if (scored[0]!.score < VPS_MIN_TITLE_SIMILARITY) return null;
  return scored[0]!.r;
}

type ResolvedBrowseHit = {
  slug: string;
  platformSlug: string;
  title: string;
  coverUrl: string | null;
  rating: number | null;
  marketValueEUR?: number | null;
};

async function resolveBrowseHit(
  titleHint: string,
  platformHint: string | null | undefined
): Promise<ResolvedBrowseHit | null> {
  const { hasHint, slug: platformSlug } = hintSlug(platformHint);
  logBarcodeScan('vps.browse.start', { titleHint, platformHint, platformSlug });
  if (hasHint && !platformSlug) {
    // Plataforma conocida pero no existe en el VPS: no podemos garantizar la plataforma.
    logBarcodeScan('vps.browse.platform_not_in_vps', { titleHint, platformHint });
    return null;
  }
  const data = await searchChollwebVps(titleHint, platformSlug, 10);
  if (!data?.results?.length) {
    logBarcodeScan('vps.browse.no_results', { titleHint, platformSlug });
    return null;
  }
  const best = pickBestResult(data.results, titleHint, platformSlug);
  if (!best) {
    logBarcodeScan('vps.browse.low_similarity', {
      titleHint,
      candidates: data.results.map((r) => `${r.title} [${r.platformSlug}]`).slice(0, 3),
    });
    return null;
  }
  logBarcodeScan('vps.browse.hit', {
    titleHint,
    slug: best.slug,
    platformSlug: best.platformSlug,
    matchedTitle: best.title,
  });
  return {
    slug: best.slug,
    platformSlug: best.platformSlug,
    title: best.title,
    coverUrl: best.coverUrl ?? null,
    rating: best.rating,
    marketValueEUR: best.marketValueEUR,
  };
}

/**
 * Busca por barcode y valida la plataforma contra el hint (si lo hay).
 * Un barcode que apunta a otra plataforma se considera falso positivo.
 */
async function resolveBarcodeHit(
  barcode: string,
  platformHint: string | null | undefined
): Promise<ResolvedBrowseHit | null> {
  const searchHit = await searchChollwebVpsByBarcode(barcode);
  if (!searchHit) return null;
  const { hasHint, slug } = hintSlug(platformHint);
  if (hasHint && searchHit.platformSlug !== slug) {
    logBarcodeScan('vps.barcode.platform_mismatch', {
      barcode,
      expected: slug,
      got: searchHit.platformSlug,
      slug: searchHit.slug,
    });
    return null;
  }
  return {
    slug: searchHit.slug,
    platformSlug: searchHit.platformSlug,
    title: searchHit.title,
    coverUrl: absoluteVpsUrl(searchHit.coverPath),
    rating: null,
  };
}

async function buildMetadataFromResolvedHit(hit: ResolvedBrowseHit): Promise<MetadataResult> {
  const detail = await getChollwebVpsDetail(hit.platformSlug, hit.slug);
  const coverUrl = hit.coverUrl ?? absoluteVpsUrl(detail?.coverPath);
  const platform = canonicalizePlatform(detail?.platform ?? hit.platformSlug);
  const isResolved = Boolean(
    (detail?.genre || hit.rating != null) && (detail?.developer || detail?.publisher)
  );

  return {
    title: detail?.title ?? hit.title,
    platform,
    version: detail?.version ?? null,
    releaseYear: detail?.releaseYear ?? null,
    genre: detail?.genre ?? null,
    developer: detail?.developer ?? null,
    publisher: detail?.publisher ?? null,
    description: detail?.description ?? null,
    rating: detail?.rating ?? hit.rating ?? null,
    franchise: null,
    coverUrl,
    headerImageUrl: coverUrl,
    status: isResolved ? 'resolved' : 'partial',
    source: 'cholloweb',
  };
}

// ── Portada ──────────────────────────────────────────────────────────────────

export async function resolveCoverFromChollwebVps(
  title: string,
  platformHint: string | null | undefined,
  barcode?: string | null
): Promise<string | null> {
  const bc = barcode?.trim();
  if (bc) {
    const byBarcode = await resolveBarcodeHit(bc, platformHint);
    if (byBarcode?.coverUrl) return byBarcode.coverUrl;
  }

  const t = title.trim();
  if (!t) return null;
  const hit = await resolveBrowseHit(t, platformHint);
  return hit?.coverUrl ?? null;
}

// ── Metadatos completos ───────────────────────────────────────────────────────

export async function resolveFromChollwebVps(
  input: ResolveInput
): Promise<MetadataResult | null> {
  const titleHint = input.titleHint?.trim();
  const barcode = input.barcode?.trim();
  const platformHint = input.platformHint?.trim() ?? null;

  // 1) Barcode primero: es la coincidencia más fiable (si cuadra la plataforma).
  if (barcode) {
    logBarcodeScan('vps.barcode_route.start', { barcode });
    const byBarcode = await resolveBarcodeHit(barcode, platformHint);
    if (byBarcode) return buildMetadataFromResolvedHit(byBarcode);
    logBarcodeScan('vps.barcode_route.search_miss', { barcode });
  }

  // 2) Título + plataforma.
  if (titleHint) {
    const browseHit = await resolveBrowseHit(titleHint, platformHint);
    return browseHit ? buildMetadataFromResolvedHit(browseHit) : null;
  }

  if (!barcode) return null;

  // 3) Solo barcode y no está en el VPS: título vía terceros (GameUPC/GPS) → browse.
  const fromTitle = await barcodeToTitle(barcode);
  if (fromTitle?.title) {
    logBarcodeScan('vps.barcode_route.title_fallback', {
      barcode,
      title: fromTitle.title,
      platformHint: fromTitle.platformHint,
      source: 'barcodeToTitle',
    });
    const browseHit = await resolveBrowseHit(
      fromTitle.title,
      fromTitle.platformHint ?? platformHint
    );
    if (browseHit) return buildMetadataFromResolvedHit(browseHit);
  }

  logBarcodeScan('vps.barcode_route.failed', { barcode });
  return null;
}

// ── Precio ────────────────────────────────────────────────────────────────────

function extractEurFromDetail(mv: VpsGameDetail['marketValue']): number | null {
  if (mv == null) return null;
  if (typeof mv === 'number') return Number.isFinite(mv) ? mv : null;
  if (typeof mv === 'object' && typeof mv.EUR === 'number' && Number.isFinite(mv.EUR)) {
    return mv.EUR;
  }
  return null;
}

export async function resolveValueFromChollwebVps(
  title: string,
  platformHint: string | null | undefined,
  barcode?: string | null
): Promise<{ cents: number; currency: string } | null> {
  const bc = barcode?.trim();
  if (bc) {
    const byBarcode = await resolveBarcodeHit(bc, platformHint);
    if (byBarcode) {
      const detail = await getChollwebVpsDetail(byBarcode.platformSlug, byBarcode.slug);
      const eur = extractEurFromDetail(detail?.marketValue ?? null);
      if (eur != null) {
        return { cents: Math.round(eur * 100), currency: 'EUR' };
      }
    }
  }

  const t = title.trim();
  if (!t) return null;

  const hit = await resolveBrowseHit(t, platformHint);
  if (!hit || hit.marketValueEUR == null) return null;

  return {
    cents: Math.round(hit.marketValueEUR * 100),
    currency: 'EUR',
  };
}
