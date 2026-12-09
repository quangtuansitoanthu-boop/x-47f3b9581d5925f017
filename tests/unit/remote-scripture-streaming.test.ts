import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import type { RemoteScriptureBook, RemoteScripturePack, RemoteScriptureProgress } from '../../src/lib/contracts/remote-scriptures';

const storage = vi.hoisted(() => ({ entries: new Map<string, { bytes: Uint8Array; headers: [string, string][] }>() }));
vi.mock('../../src/lib/browser/offline-response-cache', () => ({
  openOfflineResponseCache: async () => ({
    match: async (key: string) => {
      const saved = storage.entries.get(key);
      return saved ? new Response(new Uint8Array(saved.bytes).buffer, { headers: saved.headers }) : undefined;
    },
    put: async (key: string, response: Response) => storage.entries.set(key, {
      bytes: new Uint8Array(await response.arrayBuffer()), headers: [...response.headers],
    }),
  }),
}));
vi.mock('../../src/lib/browser/native-api', () => ({ resolvePublicUpdateUrl: (path: string) => `https://worker.test${path}` }));

function fixture() {
  const article = { id: 'stream-test', tieu_de: 'STREAM TEST', tom_tat: '', noi_dung: '<h2>STREAM TEST</h2>', danh_muc: 'KINH PHẬT',
    tags: '', tac_gia: 'Source translator', anh_url: '', link_ngoai: '', noi_bat: 0, ngay_dang: '2026-12-03',
    has_muc_luc: 1, so_tap: 1, trang_thai: 'Hoàn thành', tap_tieu_de: ['SECTION ONE'], created_at: '2026-12-03', updated_at: '2026-12-03', pdf_url: '' };
  const pack: RemoteScripturePack = { schemaVersion: 1, id: article.id, editions: { vi: { article,
    chapters: [{ id: 'stream-test:0', bai_viet_id: article.id, so_thu_tu: 0, tieu_de: 'SECTION ONE', tom_tat: '', noi_dung: '<p>Source text.</p>' }] } }, assets: [] };
  const body = JSON.stringify(pack), sha256 = createHash('sha256').update(body).digest('hex');
  const book: RemoteScriptureBook = { id: article.id, sha256, bytes: Buffer.byteLength(body), key: `scriptures/packs/${sha256}.json`,
    publishedAt: '2026-12-03', updatedAt: '2026-12-03', editions: { vi: { title: article.tieu_de, author: article.tac_gia,
      summary: '', chapterCount: 1, coverKey: `scriptures/covers/${'a'.repeat(64)}.webp` } } };
  return { book, pack, body, bytes: new TextEncoder().encode(body) };
}
function native(native = true, original?: typeof fetch) {
  vi.stubGlobal('Capacitor', { isNativePlatform: () => native, getPlatform: () => native ? 'ios' : 'web' });
  vi.stubGlobal('window', { CapacitorWebFetch: original });
}

beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); storage.entries.clear(); vi.stubGlobal('navigator', { onLine: true }); });
afterEach(() => vi.unstubAllGlobals());

it('reports intermediate iOS progress through the original browser stream before a buffering fetch could resolve', async () => {
  const data = fixture();
  const firstSize = Math.floor(data.bytes.length / 3);
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const original = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(new ReadableStream<Uint8Array>({
    start(controller) { stream = controller; controller.enqueue(data.bytes.subarray(0, firstSize)); },
  }), { headers: { 'content-type': 'application/json' } }));
  // Tái hiện proxy iOS: fetch chỉ trả Response sau khi toàn bộ body đã tải xong.
  const buffered = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await original(input, init);
    return new Response(await response.arrayBuffer(), { headers: { 'content-type': 'application/json' } });
  });
  native(true, original);
  vi.stubGlobal('fetch', buffered);
  const remote = await import('../../src/lib/browser/remote-scriptures');
  const progress: RemoteScriptureProgress[] = [];
  const pending = remote.downloadRemoteScripture(data.book, { onProgress: value => progress.push(value) });
  try {
    await vi.waitFor(() => expect(progress.some(value => value.percent > 0 && value.percent < 99)).toBe(true));
    expect(progress.at(-1)?.receivedBytes).toBe(firstSize);
    expect(progress.some(value => value.percent === 100)).toBe(false);
    expect(buffered).not.toHaveBeenCalled();
    expect(original).toHaveBeenCalledOnce();
    expect(original.mock.calls[0][1]).toMatchObject({ credentials: 'omit', cache: 'force-cache' });
  } finally {
    stream?.enqueue(data.bytes.subarray(firstSize));
    stream?.close();
  }
  expect(await pending).toEqual(data.pack);
  expect(progress.at(-1)?.percent).toBe(100);
  expect(await remote.isRemoteScriptureVersionSaved(data.book)).toBe(true);
});

it('preserves cancellation and does not commit a partial original-browser stream', async () => {
  const data = fixture();
  const reason = new Error('leave scripture');
  const controller = new AbortController();
  let cancelled = false;
  const original = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(new ReadableStream<Uint8Array>({
    start(stream) { stream.enqueue(data.bytes.subarray(0, Math.floor(data.bytes.length / 2))); },
    cancel() { cancelled = true; },
  }), { headers: { 'content-type': 'application/json' } }));
  native(true, original);
  vi.stubGlobal('fetch', vi.fn());
  const remote = await import('../../src/lib/browser/remote-scriptures');
  const progress: number[] = [];
  const pending = remote.downloadRemoteScripture(data.book, { signal: controller.signal, onProgress: value => progress.push(value.percent) });
  const rejected = expect(pending).rejects.toBe(reason);
  try { await vi.waitFor(() => expect(progress.some(value => value > 0 && value < 99)).toBe(true)); }
  finally { controller.abort(reason); }
  await rejected;
  await vi.waitFor(() => expect(cancelled).toBe(true));
  expect(original.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(original.mock.calls[0][1]?.signal?.reason).toBe(reason);
  expect(progress).not.toContain(100);
  expect(await remote.isRemoteScriptureVersionSaved(data.book)).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

it.each([{ native: false, original: true }, { native: true, original: false }])(
  'keeps ordinary fetch when native=$native and original browser fetch exists=$original', async option => {
    const data = fixture();
    const original = vi.fn();
    native(option.native, option.original ? original : undefined);
    const ordinary = vi.fn(async () => new Response(data.body, { headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', ordinary);
    const remote = await import('../../src/lib/browser/remote-scriptures');
    expect(await remote.downloadRemoteScripture(data.book)).toEqual(data.pack);
    expect(ordinary).toHaveBeenCalledOnce();
    expect(original).not.toHaveBeenCalled();
  });

it('retains an explicitly injected pack fetcher even inside a native shell', async () => {
  const data = fixture();
  const original = vi.fn();
  const ordinary = vi.fn();
  native(true, original);
  vi.stubGlobal('fetch', ordinary);
  const injected = vi.fn(async () => new Response(data.body, { headers: { 'content-type': 'application/json' } }));
  const remote = await import('../../src/lib/browser/remote-scriptures');
  expect(await remote.downloadRemoteScripture(data.book, { fetcher: injected })).toEqual(data.pack);
  expect(injected).toHaveBeenCalledOnce();
  expect(original).not.toHaveBeenCalled();
  expect(ordinary).not.toHaveBeenCalled();
});
