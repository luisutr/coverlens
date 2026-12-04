/**
 * Versionado de URLs de carátulas del VPS (covers.cholloweb.es).
 *
 * Problema: la URL de una carátula (`/covers/<plataforma>/<slug>.jpg`) no cambia cuando se
 * sustituye la imagen en el servidor (p. ej. por la versión con membrete de plataforma).
 * `expo-image` guarda en caché por URL y el servidor responde con `max-age=604800` (7 días),
 * así que la app seguía mostrando la imagen genérica antigua aunque la ficha ya apuntara a la
 * nueva.
 *
 * Solución: añadir `?v=<fecha de modificación del fichero>` (HEAD → Last-Modified/ETag). Cuando
 * el fichero cambia en el VPS, la URL cambia y la app descarga la imagen nueva.
 */

const VPS_COVER_HOST = /^https?:\/\/covers\.cholloweb\.es\//i;

export function isVpsCoverUrl(url: string | null | undefined): boolean {
  return VPS_COVER_HOST.test(url?.trim() ?? '');
}

/** Quita el parámetro de versión (`?v=…`) de una URL de carátula del VPS. */
export function stripVpsCoverVersion(url: string): string {
  return url.trim().split('?')[0]!;
}

/**
 * Devuelve la URL con `?v=<versión>` si es una carátula del VPS; cualquier otra URL se
 * devuelve sin tocar. Si el servidor no responde, se devuelve la URL original.
 */
export async function withVpsCoverVersion(url: string | null | undefined): Promise<string | null> {
  const u = url?.trim();
  if (!u) return null;
  if (!isVpsCoverUrl(u)) return u;

  const base = stripVpsCoverVersion(u);
  try {
    const res = await fetch(base, { method: 'HEAD' });
    if (!res.ok) return u;
    const lastModified = res.headers.get('last-modified');
    const etag = res.headers.get('etag');
    const t = lastModified ? Date.parse(lastModified) : NaN;
    let version: string | null = null;
    if (Number.isFinite(t)) {
      version = String(Math.floor(t / 1000));
    } else if (etag) {
      version = etag.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16) || null;
    }
    return version ? `${base}?v=${version}` : base;
  } catch {
    return u;
  }
}
