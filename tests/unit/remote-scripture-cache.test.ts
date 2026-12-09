import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CONTENT_IMAGE_CACHE } from '../../src/lib/contracts/content-updates';
import { normalizeCoverSrc } from '../../src/lib/domain/cover-url';

const state = vi.hoisted(() => ({ responses: new Map<string, { bytes: Uint8Array; headers: [string, string][] }>(), open: vi.fn() }));
vi.mock('../../src/lib/browser/offline-response-cache', () => ({
  openOfflineResponseCache: async (name: string) => {
    state.open(name);
    return {
      match: async (source: string) => {
        const saved = state.responses.get(source);
        return saved ? new Response(new Uint8Array(saved.bytes).buffer, { headers: saved.headers }) : undefined;
      },
      put: async (source: string, response: Response) => state.responses.set(source, {
        bytes: new Uint8Array(await response.arrayBuffer()), headers: [...response.headers],
      }),
    };
  },
}));
vi.mock('../../src/lib/browser/native-api', () => ({ resolvePublicUpdateUrl: (source: string) => `https://worker.test${source}` }));

beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); state.responses.clear(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('precommits validated cover aliases into the existing cover cache and reopens them offline with no image GET', async () => {
  const cover = `scriptures/covers/${'a'.repeat(64)}.webp`;
  const bytes = new Uint8Array([82, 73, 70, 70, 4, 0, 0, 0, 87, 69, 66, 80]);
  const { cacheRemoteScriptureAssets } = await import('../../src/lib/browser/remote-scripture-cache');
  await cacheRemoteScriptureAssets([{ key: cover, bytes }, { key: `scriptures/images/${'b'.repeat(64)}.webp`, bytes }]);
  expect(state.open).toHaveBeenCalledWith(CONTENT_IMAGE_CACHE);
  expect([...state.responses.keys()]).toEqual([
    `https://worker.test/api/public-media/${cover}`, `/api/public-media/${cover}`, `https://media.quangtu.vn/${cover}`,
  ]);
  expect([...state.responses.values()].every(value => new Headers(value.headers).get('content-type') === 'image/webp')).toBe(true);
  vi.stubGlobal('navigator', { onLine: false });
  vi.stubGlobal('fetch', vi.fn());
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:offline-scripture-cover');
  const { getSessionCover } = await import('../../src/lib/browser/session-cover');
  expect(await getSessionCover(normalizeCoverSrc(`https://worker.test/api/public-media/${cover}`))).toBe('blob:offline-scripture-cover');
  expect(await getSessionCover(normalizeCoverSrc(`/api/public-media/${cover}`))).toBe('blob:offline-scripture-cover');
  expect(await getSessionCover(normalizeCoverSrc(`https://media.quangtu.vn/${cover}`))).toBe('blob:offline-scripture-cover');
  expect(fetch).not.toHaveBeenCalled();
});
