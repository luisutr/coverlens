import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isVpsCoverUrl,
  stripVpsCoverVersion,
  withVpsCoverVersion,
} from '../services/utils/vpsCoverVersion';

const COVER = 'https://covers.cholloweb.es/covers/ps4/the-house-of-the-dead-remake.jpg';

function headResponse(headers: Record<string, string>, ok = true): Response {
  return new Response(null, { status: ok ? 200 : 404, headers });
}

describe('vpsCoverVersion', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reconoce carátulas del VPS y quita el parámetro de versión', () => {
    expect(isVpsCoverUrl(COVER)).toBe(true);
    expect(isVpsCoverUrl('https://images.igdb.com/x.jpg')).toBe(false);
    expect(stripVpsCoverVersion(`${COVER}?v=123`)).toBe(COVER);
  });

  it('añade ?v=<Last-Modified en segundos> a la URL del VPS', async () => {
    const lm = 'Wed, 02 Dec 2026 11:05:52 GMT';
    const spy = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(headResponse({ 'last-modified': lm }));
    const out = await withVpsCoverVersion(COVER);
    expect(out).toBe(`${COVER}?v=${Math.floor(Date.parse(lm) / 1000)}`);
    expect(spy.mock.calls[0]![1]).toMatchObject({ method: 'HEAD' });
  });

  it('cambia la URL cuando el fichero cambia en el servidor (rompe la caché)', async () => {
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(headResponse({ 'last-modified': 'Mon, 01 Dec 2026 10:00:00 GMT' }))
      .mockResolvedValueOnce(headResponse({ 'last-modified': 'Wed, 02 Dec 2026 11:05:52 GMT' }));
    const before = await withVpsCoverVersion(COVER);
    const after = await withVpsCoverVersion(before);
    expect(after).not.toBe(before);
    expect(after!.split('?')[0]).toBe(COVER);
  });

  it('usa ETag si no hay Last-Modified y no toca URLs ajenas al VPS', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(headResponse({ etag: '"ba9f7-6b10343a"' }));
    expect(await withVpsCoverVersion(COVER)).toBe(`${COVER}?v=ba9f76b10343a`);
    const spy = vi.spyOn(global, 'fetch');
    expect(await withVpsCoverVersion('https://images.igdb.com/x.jpg')).toBe('https://images.igdb.com/x.jpg');
    expect(spy).not.toHaveBeenCalledTimes(2);
  });

  it('devuelve la URL original si el servidor falla', async () => {
    vi.spyOn(global, 'fetch').mockRejectedValueOnce(new Error('network'));
    expect(await withVpsCoverVersion(COVER)).toBe(COVER);
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(headResponse({}, false));
    expect(await withVpsCoverVersion(COVER)).toBe(COVER);
  });
});
