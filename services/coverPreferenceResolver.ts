import type { CoverSourcePreferences } from './coverSourcePreferences';
import { loadCoverSourcePreferences } from './coverSourcePreferences';
import { resolveCoverFromChollwebVps } from './providers/chollwebVpsProvider';
import { resolveCoverFromGameplayStoresSearch } from './providers/gameplayStoresCoverProvider';
import { resolveCoverFromScreenScraperSearch } from './providers/screenScraperProvider';
import { resolveCoverFromSteamGridDb } from './providers/steamGridDbProvider';
import { withVpsCoverVersion } from './utils/vpsCoverVersion';

export type CoverResolution = { url: string | null; source: string | null };

/**
 * Portada del catálogo: orden y fuentes activas vienen de preferencias (Ajustes).
 * Por defecto: GameplayStores → SteamGridDB → URL IGDB de metadatos → ScreenScraper.
 */
export async function resolvePreferredCoverWithSource(
  title: string,
  platformHint: string | null | undefined,
  igdbOrOtherFallback: string | null | undefined,
  prefsOverride?: CoverSourcePreferences | null,
  barcode?: string | null
): Promise<CoverResolution> {
  const t = title.trim();
  const bc = barcode?.trim() || null;
  const igdb = igdbOrOtherFallback?.trim() || null;

  const prefs = prefsOverride ?? (await loadCoverSourcePreferences());

  if (!t && !bc) {
    if (igdb && prefs.enabled.igdb) return { url: igdb, source: 'igdb' };
    return { url: null, source: null };
  }

  for (const id of prefs.order) {
    if (!prefs.enabled[id]) continue;
    switch (id) {
      case 'cholloweb': {
        const u = await resolveCoverFromChollwebVps(t, platformHint, bc);
        // ?v=<fecha del fichero>: evita que expo-image / HTTP sirvan la carátula antigua en caché.
        if (u) return { url: (await withVpsCoverVersion(u)) ?? u, source: 'cholloweb' };
        break;
      }
      case 'gameplaystores': {
        const u = await resolveCoverFromGameplayStoresSearch(t, platformHint);
        if (u) return { url: u, source: 'gameplaystores' };
        break;
      }
      case 'steamgriddb': {
        const u = await resolveCoverFromSteamGridDb(t);
        if (u) return { url: u, source: 'steamgriddb' };
        break;
      }
      case 'igdb': {
        if (igdb) return { url: igdb, source: 'igdb' };
        break;
      }
      case 'screenscraper': {
        const u = await resolveCoverFromScreenScraperSearch(t, platformHint);
        if (u) return { url: u, source: 'screenscraper' };
        break;
      }
    }
  }

  return { url: null, source: null };
}

export async function resolvePreferredCoverUrl(
  title: string,
  platformHint: string | null | undefined,
  igdbOrOtherFallback: string | null | undefined,
  prefsOverride?: CoverSourcePreferences | null,
  barcode?: string | null
): Promise<string | null> {
  const { url } = await resolvePreferredCoverWithSource(
    title,
    platformHint,
    igdbOrOtherFallback,
    prefsOverride,
    barcode
  );
  return url;
}
