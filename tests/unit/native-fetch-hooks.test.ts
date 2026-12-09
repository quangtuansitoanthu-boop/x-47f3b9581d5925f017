import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ read: vi.fn(), store: vi.fn(), available: vi.fn(async response => response), blocked: vi.fn(() => false) }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true }, CapacitorHttp: { request: vi.fn() } }));
vi.mock('$lib/browser/native-api-cache', () => ({ readOfflineApiResponse: mocks.read, storeApiResponse: mocks.store }));
vi.mock('$lib/browser/ios-content-policy', () => ({ availableContentResponse: mocks.available, blockedContentRequest: mocks.blocked }));

let activeOrigin: string;
let fetcher: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.read.mockReset().mockResolvedValue(null);
  mocks.blocked.mockReset().mockReturnValue(false);
  activeOrigin = 'https://quangtu.vn';
  fetcher = vi.fn(async () => Response.json({ articles: [] }));
  vi.stubGlobal('window', { location: { origin: 'capacitor://localhost' }, fetch: fetcher });
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('localStorage', { getItem: () => activeOrigin });
});
afterEach(() => vi.unstubAllGlobals());

it.each([
  [503, 'application/json'], [429, 'application/json'], [200, 'text/html'], [404, 'text/html'],
])('uses offline content after a network failure and worker HTTP %s (%s)', async (status, type) => {
  await import('../../src/hooks.client');
  fetcher.mockRejectedValueOnce(new TypeError('primary network failed'));
  fetcher.mockResolvedValueOnce(new Response(type === 'text/html' ? '<html>Unavailable</html>' : '{}', {
    status, headers: { 'content-type': type },
  }));
  mocks.read.mockResolvedValueOnce(Response.json({ articles: ['saved-on-device'] }));
  const response = await window.fetch('/api/articles');
  expect(await response.json()).toEqual({ articles: ['saved-on-device'] });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(mocks.read).toHaveBeenCalledOnce();
  expect(mocks.store).not.toHaveBeenCalled();
});

it.each([[401, 'application/json'], [403, 'text/html'], [404, 'application/json']])(
  'preserves authoritative worker HTTP %s (%s) after a primary network failure', async (status, type) => {
    await import('../../src/hooks.client');
    const denied = new Response('denied', { status, headers: { 'content-type': type } });
    fetcher.mockRejectedValueOnce(new TypeError('primary network failed'));
    fetcher.mockResolvedValueOnce(denied);
    expect(await window.fetch('/api/articles')).toBe(denied);
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.store).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(2);
  },
);

it('returns the worker failure when neither server nor saved content is available', async () => {
  await import('../../src/hooks.client');
  const failure = Response.json({ error: 'unavailable' }, { status: 503 });
  fetcher.mockRejectedValueOnce(new TypeError('primary network failed'));
  fetcher.mockResolvedValueOnce(failure);
  mocks.read.mockResolvedValueOnce(null);
  expect(await window.fetch('/api/articles')).toBe(failure);
  expect(mocks.read).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('keeps an abort during worker failover instead of returning saved content', async () => {
  await import('../../src/hooks.client');
  const abort = new DOMException('Cancelled', 'AbortError');
  fetcher.mockRejectedValueOnce(new TypeError('primary network failed'));
  fetcher.mockRejectedValueOnce(abort);
  await expect(window.fetch('/api/articles')).rejects.toBe(abort);
  expect(mocks.read).not.toHaveBeenCalled();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('keeps cache and iOS content policy active after changing backend during the same session', async () => {
  await import('../../src/hooks.client');
  await window.fetch('/api/articles');
  activeOrigin = 'https://quangtu-web.quangtu-ansitoanthu.workers.dev';
  await window.fetch('/api/articles');
  expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([
    'https://quangtu.vn/api/articles', `${activeOrigin}/api/articles`,
  ]);
  expect(mocks.store).toHaveBeenCalledTimes(2);
  expect(mocks.store.mock.calls[1][0].origin).toBe(activeOrigin);
  expect(mocks.available).toHaveBeenCalledTimes(2);
  vi.stubGlobal('navigator', { onLine: false });
  mocks.read.mockResolvedValueOnce(Response.json({ articles: ['offline'] }));
  expect(await (await window.fetch('/api/articles')).json()).toEqual({ articles: ['offline'] });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(mocks.available).toHaveBeenCalledTimes(3);
});

it('does not cache arbitrary external origins', async () => {
  await import('../../src/hooks.client');
  await window.fetch('https://untrusted.example/api/articles');
  expect(fetcher).toHaveBeenCalledOnce();
  expect(mocks.store).not.toHaveBeenCalled();
  expect(mocks.available).not.toHaveBeenCalled();
});

it.each(['/api/session', '/api/health'])('keeps %s failures live instead of treating bundled data as verification', async path => {
  await import('../../src/hooks.client');
  const failure = Response.json({ error: 'unavailable' }, { status: 503 });
  fetcher.mockResolvedValueOnce(failure);
  expect(await window.fetch(path)).toBe(failure);
  for (const error of [new TypeError('offline'), new DOMException('Timed out', 'TimeoutError')]) {
    fetcher.mockRejectedValueOnce(error);
    await expect(window.fetch(path)).rejects.toBe(error);
  }
  vi.stubGlobal('navigator', { onLine: false });
  fetcher.mockRejectedValueOnce(new TypeError('offline'));
  await expect(window.fetch(path)).rejects.toThrow('offline');
  expect(mocks.read).not.toHaveBeenCalled();
  expect(mocks.store).not.toHaveBeenCalled();
});

it('fails over public GET requests from quangtu.vn to workers.dev when online primary fails or returns parked HTML', async () => {
  await import('../../src/hooks.client');
  fetcher.mockRejectedValueOnce(new TypeError('DNS_PROBE_FINISHED_NXDOMAIN'));
  fetcher.mockResolvedValueOnce(Response.json({ articles: ['from-workers'] }));
  const res1 = await window.fetch('/api/articles');
  expect(await res1.json()).toEqual({ articles: ['from-workers'] });
  expect(String(fetcher.mock.calls[0][0])).toBe('https://quangtu.vn/api/articles');
  expect(String(fetcher.mock.calls[1][0])).toBe('https://quangtu-web.quangtu-ansitoanthu.workers.dev/api/articles');
  expect((fetcher.mock.calls[1][1] as RequestInit | undefined)?.credentials).toBe('omit');

  fetcher.mockResolvedValueOnce(new Response('<html>parked domain</html>', { status: 200, headers: { 'content-type': 'text/html' } }));
  fetcher.mockResolvedValueOnce(Response.json({ minVersion: '1.0.0' }));
  const res2 = await window.fetch('/api/app-version');
  expect(await res2.json()).toEqual({ minVersion: '1.0.0' });
  expect(String(fetcher.mock.calls[3][0])).toBe('https://quangtu-web.quangtu-ansitoanthu.workers.dev/api/app-version');
});

it('falls back directly to offline cache/bundle on HTTP 429 without sending an extra failover request', async () => {
  await import('../../src/hooks.client');
  const rateLimited = Response.json({ error: 'rate_limited' }, { status: 429 });
  fetcher.mockResolvedValueOnce(rateLimited);
  mocks.read.mockResolvedValueOnce(Response.json({ articles: ['offline-429'] }));

  const res1 = await window.fetch('/api/articles');
  expect(res1.status).toBe(200);
  expect(await res1.json()).toEqual({ articles: ['offline-429'] });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(mocks.store).not.toHaveBeenCalled();

  const rateLimitedNoCache = Response.json({ error: 'rate_limited' }, { status: 429 });
  fetcher.mockResolvedValueOnce(rateLimitedNoCache);
  mocks.read.mockResolvedValueOnce(null);

  const res2 = await window.fetch('/api/articles');
  expect(res2).toBe(rateLimitedNoCache);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('returns 404 JSON for blocked content on iOS 15-16 without Response.json static helper', async () => {
  const BrowserResponse = Response;
  class LegacyResponse extends BrowserResponse {}
  Object.defineProperty(LegacyResponse, 'json', { value: undefined });
  vi.stubGlobal('Response', LegacyResponse);
  mocks.blocked.mockReturnValue(true);
  await import('../../src/hooks.client');
  const res = await window.fetch('/api/articles/excluded-id');
  expect(res.status).toBe(404);
  expect(await res.text()).toBe('null');
  expect(fetcher).not.toHaveBeenCalled();
});

it('times out a stalled primary GET after 12s and falls back to offline cache', async () => {
  vi.useFakeTimers();
  try {
    await import('../../src/hooks.client');
    fetcher.mockImplementationOnce((_url: RequestInfo | URL, init?: RequestInit) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason ?? new DOMException('Timed out', 'TimeoutError')), { once: true });
    }));
    fetcher.mockRejectedValueOnce(new TypeError('worker offline'));
    mocks.read.mockResolvedValueOnce(new Response(JSON.stringify({ articles: ['cached-after-timeout'] }), { headers: { 'content-type': 'application/json' } }));
    const pending = window.fetch('/api/articles');
    await vi.advanceTimersByTimeAsync(12_000);
    const res = await pending;
    expect(await res.json()).toEqual({ articles: ['cached-after-timeout'] });
    expect(mocks.read).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});
