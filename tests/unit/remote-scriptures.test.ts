import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { JSDOM } from 'jsdom';
import type { RemoteScriptureBook, RemoteScripturePack, RemoteScriptureProgress } from '../../src/lib/contracts/remote-scriptures';

const storage = vi.hoisted(() => ({ entries: new Map<string, Uint8Array>(), failure: null as unknown, puts: 0,
  beforeMatch: null as null | ((key: string) => Promise<void>), assetSaves: vi.fn() }));
vi.mock('../../src/lib/browser/remote-scripture-cache', () => ({
  remoteScripturePublicUrl: (key: string) => `/api/public-media/${key}`,
  remoteScriptureCdnUrl: (key: string) => `https://media.quangtu.vn/${key}`,
  remoteScriptureFetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init),
  cacheRemoteScriptureAssets: async (assets: unknown) => { await storage.assetSaves(assets); },
  openRemoteScriptureCache: async () => ({
    match: async (key: string) => {
      await storage.beforeMatch?.(key);
      const bytes = storage.entries.get(key);
      return bytes ? new Response(new Uint8Array(bytes).buffer, { headers: { 'content-type': 'application/json' } }) : undefined;
    },
    put: async (key: string, response: Response) => {
      if (storage.failure) throw storage.failure;
      storage.puts++;
      storage.entries.set(key, new Uint8Array(await response.arrayBuffer()));
    },
  }),
}));

const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
const cover = `scriptures/covers/${'a'.repeat(64)}.webp`;
const cacheKey = (book: RemoteScriptureBook) => `https://tutam-cache.local/${book.key}`;

function fixture(options: { en?: boolean; image?: boolean; cover?: boolean } = {}) {
  const article = {
    id: 'test-scripture', tieu_de: 'KINH THỬ', tom_tat: 'Bản Việt', noi_dung: '<h2>KINH THỬ</h2>',
    danh_muc: 'KINH PHẬT', tags: 'kinh', tac_gia: 'Dịch giả Việt', anh_url: '', link_ngoai: '', noi_bat: 0,
    ngay_dang: '2026-12-03', has_muc_luc: 1, so_tap: 2, trang_thai: 'Hoàn thành', tap_tieu_de: ['PHẦN 1', 'PHẦN 2'],
    created_at: '2026-12-03', updated_at: '2026-12-03', pdf_url: '',
  };
  const chapter = (index: number) => ({ id: `test-scripture:${index}`, bai_viet_id: article.id,
    so_thu_tu: index, tieu_de: `PHẦN ${index + 1}`, tom_tat: '', noi_dung: '<p>Kinh văn.</p>' });
  const pack: RemoteScripturePack = { schemaVersion: 1, id: article.id,
    editions: { vi: { article, chapters: [chapter(0), chapter(1)] } }, assets: [] };
  const book: RemoteScriptureBook = { id: article.id, sha256: '', bytes: 0, key: '', publishedAt: '2026-12-03', updatedAt: '2026-12-03',
    editions: { vi: { title: article.tieu_de, author: article.tac_gia, summary: article.tom_tat, chapterCount: 2, coverKey: cover } } };
  if (options.en) {
    pack.editions.en = { article: { ...article, tieu_de: 'TEST SUTRA', so_tap: 1, tap_tieu_de: ['SECTION 1'] },
      chapters: [{ ...chapter(0), id: 'test-scripture:en:0', tieu_de: 'SECTION 1', noi_dung: '<p>English source.</p>' }] };
    book.editions.en = { title: 'TEST SUTRA', author: 'English translator', summary: 'Root sutra only', chapterCount: 1, coverKey: cover };
  }
  if (options.image || options.cover) {
    // Một WEBP 1px thật để action chỉ tạo Blob từ tài nguyên trong gói đã xác minh.
    const bytes = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');
    const sha256 = hash(bytes);
    const key = `scriptures/${options.cover ? 'covers' : 'images'}/${sha256}.webp`;
    pack.assets = [{ key, contentType: 'image/webp', sha256, base64: bytes.toString('base64') }];
    if (options.image) pack.editions.vi.chapters[0].noi_dung += `<img class="remote-scripture-asset-${sha256}" alt="Phụ lục">`;
    if (options.cover) { book.editions.vi.coverKey = key; pack.editions.vi.article.anh_url = `https://media.quangtu.vn/${key}`; }
  }
  return finalize(pack, book);
}
function finalize(pack: RemoteScripturePack, book: RemoteScriptureBook) {
  const body = JSON.stringify(pack);
  const sha256 = hash(body);
  return { pack, body, book: { ...book, sha256, bytes: Buffer.byteLength(body), key: `scriptures/packs/${sha256}.json` } };
}
const module = () => import('../../src/lib/browser/remote-scriptures');
const response = (body: string) => new Response(body, { headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  vi.resetModules();
  storage.entries.clear(); storage.failure = null; storage.puts = 0; storage.beforeMatch = null;
  storage.assetSaves.mockReset();
  vi.stubGlobal('navigator', { onLine: true });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('keeps SSR metadata seeded without requesting a manifest or content', async () => {
  const remote = await module();
  const fetcher = vi.fn();
  const books = await remote.loadRemoteScriptureCatalog(fetcher);
  expect(books.length).toBeGreaterThan(0);
  expect(fetcher).not.toHaveBeenCalled();
  expect(remote.getRemoteScriptureBook(books[0].id)).toEqual(books[0]);
});

it('refreshes only the small catalog once per TTL, retaining it on an invalid revision', async () => {
  vi.stubGlobal('window', {});
  const { book } = fixture();
  const books = [book];
  const catalog = { schemaVersion: 1, revision: hash(JSON.stringify(books)), updatedAt: '2099-01-01', books };
  const fetcher = vi.fn(async () => Response.json(catalog));
  const remote = await module();
  expect(await remote.loadRemoteScriptureCatalog(fetcher)).toEqual(books);
  expect(await remote.loadRemoteScriptureCatalog(fetcher)).toEqual(books);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher.mock.calls[0][0]).toBe('/api/public-media/scriptures/catalog-v1.json');
  vi.resetModules();
  const reopened = await module();
  const invalid = vi.fn(async () => Response.json({ ...catalog, revision: 'f'.repeat(64), books: [] }));
  expect(await reopened.loadRemoteScriptureCatalog(invalid)).toEqual(books);
});

it('downloads one validated pack, saves atomically, and emits 100 only after saving', async () => {
  const { book, body, pack } = fixture({ en: true });
  const remote = await module();
  const progress: RemoteScriptureProgress[] = [];
  const fetcher = vi.fn(async () => response(body));
  const saved = await remote.downloadRemoteScripture(book, { fetcher, onProgress: value => {
    progress.push(value);
    if (value.percent === 100) expect(storage.entries.has(cacheKey(book))).toBe(true);
  } });
  expect(saved).toEqual(pack);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher.mock.calls[0][0]).toBe(`/api/public-media/${book.key}`);
  expect(progress.at(-1)).toEqual({ receivedBytes: book.bytes, totalBytes: book.bytes, percent: 100 });
  expect(progress.slice(0, -1).every(value => value.percent <= 99)).toBe(true);
  expect(remote.selectRemoteScriptureEdition(saved, 'en')?.chapters).toHaveLength(1);
  expect(remote.selectRemoteScriptureEdition(saved, 'vi')?.chapters).toHaveLength(2);
  expect(await remote.downloadRemoteScripture(book, { fetcher })).toEqual(pack);
  expect(fetcher).toHaveBeenCalledOnce();
});

it('reads the persisted pack after a module restart without any network', async () => {
  const { book, body, pack } = fixture();
  const first = await module();
  await first.downloadRemoteScripture(book, { fetcher: vi.fn(async () => response(body)) });
  vi.resetModules();
  vi.stubGlobal('fetch', vi.fn());
  const reopened = await module();
  expect(await reopened.readSavedRemoteScripture(book)).toEqual(pack);
  expect(fetch).not.toHaveBeenCalled();
  expect(reopened.selectRemoteScriptureEdition(pack, 'en')).toBeNull();
});

it('never substitutes Vietnamese text for a missing English edition', async () => {
  const remote = await module();
  const { pack } = fixture();
  expect(remote.selectRemoteScriptureEdition(pack, 'en')).toBeNull();
  expect(remote.hasRemoteScriptureEnglish('unknown-book')).toBe(false);
});

it('checks only the committed metadata and raw presence without hashing or parsing the full book', async () => {
  const { book, body } = fixture();
  const remote = await module();
  expect(await remote.isRemoteScriptureVersionSaved(book)).toBe(false);
  await remote.downloadRemoteScripture(book, { fetcher: vi.fn(async () => response(body)) });
  vi.resetModules();
  const reopened = await module();
  const parse = vi.spyOn(JSON, 'parse');
  const sha = vi.spyOn(crypto.subtle, 'digest');
  vi.stubGlobal('fetch', vi.fn());
  expect(await reopened.isRemoteScriptureVersionSaved(book)).toBe(true);
  expect(parse.mock.calls.some(([value]) => value === body)).toBe(false);
  expect(sha).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  storage.entries.delete(cacheKey(book));
  expect(await reopened.isRemoteScriptureVersionSaved(book)).toBe(false);
});

it('makes a verified inline cover available as a memoized offline Blob URL without another GET', async () => {
  const { book, body, pack } = fixture({ cover: true });
  const remote = await module();
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:scripture-cover');
  const fetcher = vi.fn(async () => response(body));
  await remote.downloadRemoteScripture(book, { fetcher });
  expect(storage.assetSaves).toHaveBeenCalledOnce();
  expect(remote.remoteScriptureImageUrl(pack.assets[0].key)).toBe('blob:scripture-cover');
  expect(remote.remoteScriptureImageUrl(pack.assets[0].key)).toBe('blob:scripture-cover');
  expect(create).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledOnce();
  vi.resetModules();
  vi.stubGlobal('navigator', { onLine: false });
  vi.stubGlobal('fetch', vi.fn());
  const reopened = await module();
  await reopened.readSavedRemoteScripture(book);
  expect(reopened.remoteScriptureImageUrl(pack.assets[0].key)).toBe('blob:scripture-cover');
  expect(fetch).not.toHaveBeenCalled();
});

it.each(['wrong-cover-key', 'duplicate-hash'] as const)('rejects inline cover asset %s before committing', async mode => {
  const initial = fixture({ cover: true });
  if (mode === 'wrong-cover-key') initial.pack.assets[0].key = `scriptures/covers/${'b'.repeat(64)}.webp`;
  else initial.pack.assets.push({ ...initial.pack.assets[0], key: `scriptures/images/${initial.pack.assets[0].sha256}.webp` });
  const { book, body } = finalize(initial.pack, initial.book);
  const remote = await module();
  await expect(remote.downloadRemoteScripture(book, { fetcher: vi.fn(async () => response(body)) })).rejects.toThrow('invalid_asset');
  expect(storage.puts).toBe(0);
  expect(await remote.isRemoteScriptureVersionSaved(book)).toBe(false);
});

it('does not commit a book when its validated inline covers cannot be saved', async () => {
  const { book, body } = fixture({ cover: true });
  storage.assetSaves.mockRejectedValueOnce(new DOMException('Cover storage full', 'QuotaExceededError'));
  const remote = await module();
  const progress: number[] = [];
  await expect(remote.downloadRemoteScripture(book, { fetcher: vi.fn(async () => response(body)), onProgress: p => progress.push(p.percent) }))
    .rejects.toMatchObject({ name: 'QuotaExceededError' });
  expect(await remote.isRemoteScriptureVersionSaved(book)).toBe(false);
  expect(await remote.readSavedRemoteScripture(book)).toBeNull();
  expect(progress).not.toContain(100);
});

it('scopes progress by edition only for registered remote scriptures', async () => {
  const remote = await module();
  const [book] = await remote.loadRemoteScriptureCatalog(vi.fn());
  expect(remote.remoteScriptureProgressId(book.id, 'vi')).toBe(`${book.id}:vi`);
  expect(remote.remoteScriptureProgressId(book.id, 'en')).toBe(`${book.id}:en`);
  expect(remote.remoteScriptureProgressId('tt_kinh_trung_bo', 'vi')).toBe('tt_kinh_trung_bo');
  expect(remote.remoteScriptureProgressId('tt_kinh_trung_bo', 'en')).toBe('tt_kinh_trung_bo');
});

it.each(['older', 'hash', 'same-day-older-entry'] as const)('does not let an %s cached catalog replace newer seed metadata', async mode => {
  const seeded = await module();
  const books = await seeded.loadRemoteScriptureCatalog(vi.fn());
  const candidateBooks = structuredClone(books);
  if (mode === 'same-day-older-entry') candidateBooks[0].updatedAt = '2000-01-01';
  if (mode === 'hash') candidateBooks[0].editions.vi.title = 'NỘI DUNG CACHE HỎNG';
  const catalog = { schemaVersion: 1,
    revision: mode === 'hash' ? 'f'.repeat(64) : hash(JSON.stringify(candidateBooks)),
    updatedAt: mode === 'hash' ? '2099-01-01' : mode === 'same-day-older-entry' ? '2026-12-03' : '2000-01-01', books: candidateBooks };
  if (mode === 'older') catalog.books = [];
  if (mode === 'older') catalog.revision = hash(JSON.stringify(catalog.books));
  storage.entries.set('https://tutam-cache.local/scriptures/catalog-v1.json', new TextEncoder().encode(JSON.stringify(catalog)));
  vi.resetModules();
  vi.stubGlobal('window', {});
  vi.stubGlobal('navigator', { onLine: false });
  const reopened = await module();
  expect(await reopened.loadRemoteScriptureCatalog(vi.fn())).toEqual(books);
});

it.each(['hash', 'bytes', 'count', 'order', 'asset', 'image-src'] as const)('rejects an invalid %s before committing', async mode => {
  const initial = fixture({ image: mode === 'asset' || mode === 'image-src' });
  let { pack, body, book } = initial;
  if (mode === 'hash') book = { ...book, sha256: '0'.repeat(64), key: `scriptures/packs/${'0'.repeat(64)}.json` };
  if (mode === 'bytes') book = { ...book, bytes: book.bytes + 1 };
  if (mode === 'count') { pack.editions.vi.chapters.pop(); ({ body, book } = finalize(pack, book)); }
  if (mode === 'order') { pack.editions.vi.chapters[1].so_thu_tu = 9; ({ body, book } = finalize(pack, book)); }
  if (mode === 'asset') { pack.assets[0].base64 = btoa('not a webp'); ({ body, book } = finalize(pack, book)); }
  if (mode === 'image-src') { pack.editions.vi.chapters[0].noi_dung = pack.editions.vi.chapters[0].noi_dung.replace('<img ', '<img src="https://example.com/image.webp" '); ({ body, book } = finalize(pack, book)); }
  const remote = await module();
  const progress: number[] = [];
  await expect(remote.downloadRemoteScripture(book, { fetcher: vi.fn(async () => response(body)), onProgress: p => progress.push(p.percent) })).rejects.toThrow();
  expect(storage.puts).toBe(0);
  expect(progress).not.toContain(100);
  expect(await remote.readSavedRemoteScripture(book)).toBeNull();
});

it('preserves a good older revision and does not report completion when quota fails', async () => {
  const original = fixture();
  const remote = await module();
  await remote.downloadRemoteScripture(original.book, { fetcher: vi.fn(async () => response(original.body)) });
  const newer = fixture();
  newer.pack.editions.vi.chapters[0].noi_dung = '<p>Nội dung mới.</p>';
  const next = finalize(newer.pack, newer.book);
  storage.failure = new DOMException('Storage full', 'QuotaExceededError');
  const progress: number[] = [];
  await expect(remote.downloadRemoteScripture(next.book, { fetcher: vi.fn(async () => response(next.body)), onProgress: p => progress.push(p.percent) })).rejects.toMatchObject({ name: 'QuotaExceededError' });
  expect(progress).not.toContain(100);
  expect(storage.entries.has(cacheKey(original.book))).toBe(true);
  expect(storage.entries.has(cacheKey(next.book))).toBe(false);
  expect(await remote.readSavedRemoteScripture(next.book)).toEqual(original.pack);
  vi.resetModules();
  vi.stubGlobal('fetch', vi.fn());
  expect(await (await module()).readSavedRemoteScripture(next.book)).toEqual(original.pack);
  expect(fetch).not.toHaveBeenCalled();
});

it('keeps the previous committed edition readable when a newer catalog points to an unavailable pack', async () => {
  const original = fixture();
  const remote = await module();
  await remote.downloadRemoteScripture(original.book, { fetcher: vi.fn(async () => response(original.body)) });
  const changed = fixture();
  changed.pack.editions.vi.chapters[0].noi_dung = '<p>Bản mới.</p>';
  const next = finalize(changed.pack, changed.book);
  vi.resetModules();
  const reopened = await module();
  expect(await reopened.readSavedRemoteScripture(next.book)).toEqual(original.pack);
  const fetcher = vi.fn(async () => new Response('Unavailable', { status: 503 }));
  await expect(reopened.downloadRemoteScripture(next.book, { fetcher })).rejects.toThrow('download_failed');
  expect(fetcher).toHaveBeenCalledOnce();
  expect(await reopened.readSavedRemoteScripture(next.book)).toEqual(original.pack);
});

it('does not expose an uncommitted revision when the committed-pointer write fails', async () => {
  const original = fixture();
  const remote = await module();
  await remote.downloadRemoteScripture(original.book, { fetcher: vi.fn(async () => response(original.body)) });
  const changed = fixture();
  changed.pack.editions.vi.chapters[0].noi_dung = '<p>Chưa commit.</p>';
  const next = finalize(changed.pack, changed.book);
  // Blob đã lưu trước lỗi commit được giữ để lượt tải rõ ràng sau có thể thử commit lại.
  storage.entries.set(cacheKey(next.book), new TextEncoder().encode(next.body));
  storage.failure = new DOMException('Storage full', 'QuotaExceededError');
  await expect(remote.downloadRemoteScripture(next.book, { fetcher: vi.fn() })).rejects.toMatchObject({ name: 'QuotaExceededError' });
  expect(await remote.readSavedRemoteScripture(next.book)).toEqual(original.pack);
  vi.resetModules();
  expect(await (await module()).readSavedRemoteScripture(next.book)).toEqual(original.pack);
});

it('does not let a slow old-cache read overwrite a newer successful commit', async () => {
  const original = fixture();
  await (await module()).downloadRemoteScripture(original.book, { fetcher: vi.fn(async () => response(original.body)) });
  const changed = fixture();
  changed.pack.editions.vi.chapters[0].noi_dung = '<p>Bản mới đã commit.</p>';
  const next = finalize(changed.pack, changed.book);
  vi.resetModules();
  const remote = await module();
  let release!: () => void;
  let oldReadStarted = false;
  storage.beforeMatch = async key => {
    if (key === cacheKey(original.book)) {
      oldReadStarted = true;
      await new Promise<void>(resolve => { release = resolve; });
    }
  };
  const slowRead = remote.readSavedRemoteScripture(next.book);
  await vi.waitFor(() => expect(oldReadStarted).toBe(true));
  await remote.downloadRemoteScripture(next.book, { fetcher: vi.fn(async () => response(next.body)) });
  release();
  expect(await slowRead).toEqual(next.pack);
  expect(await remote.readSavedRemoteScripture(next.book)).toEqual(next.pack);
});

it('does not coalesce different book identities that incorrectly claim the same pack SHA', async () => {
  const { book, body, pack } = fixture();
  const otherBook = { ...book, id: 'another-book' };
  const remote = await module();
  let finish!: () => void;
  const started: string[] = [];
  const gate = new Promise<void>(resolve => { finish = resolve; });
  const fetcher = vi.fn(async (url: RequestInfo | URL) => { started.push(String(url)); await gate; return response(body); });
  const valid = remote.downloadRemoteScripture(book, { fetcher });
  const invalid = remote.downloadRemoteScripture(otherBook, { fetcher });
  const rejected = expect(invalid).rejects.toThrow('invalid_pack');
  await vi.waitFor(() => expect(started).toHaveLength(2));
  finish();
  expect(await valid).toEqual(pack);
  await rejected;
  expect(await remote.readSavedRemoteScripture(otherBook)).toBeNull();
});

it('coalesces two callers and aborts only the caller that left', async () => {
  const { book, body, pack } = fixture();
  const remote = await module();
  let finish!: (value: Response) => void;
  const fetcher = vi.fn((_url: RequestInfo | URL, _init?: RequestInit) => new Promise<Response>(resolve => { finish = resolve; }));
  const controller = new AbortController();
  const first = remote.downloadRemoteScripture(book, { fetcher, signal: controller.signal });
  const second = remote.downloadRemoteScripture(book, { fetcher });
  const rejected = expect(first).rejects.toThrow('left reader');
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  controller.abort(new Error('left reader'));
  await rejected;
  expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false);
  finish(response(body));
  expect(await second).toEqual(pack);
  expect(storage.puts).toBe(2);
});

it('aborts an incomplete stream without persisting it or reporting 100', async () => {
  const { book, body } = fixture();
  const remote = await module();
  const controller = new AbortController();
  const progress: number[] = [];
  let cancelled = false;
  const bytes = new TextEncoder().encode(body);
  const fetcher = vi.fn(async () => new Response(new ReadableStream({
    start(stream) { stream.enqueue(bytes.subarray(0, Math.floor(bytes.length / 2))); },
    cancel() { cancelled = true; },
  }), { headers: { 'content-type': 'application/json' } }));
  const pending = remote.downloadRemoteScripture(book, { fetcher, signal: controller.signal, onProgress: value => {
    progress.push(value.percent);
    if (value.receivedBytes > 0) controller.abort(new Error('cancel download'));
  } });
  await expect(pending).rejects.toThrow('cancel download');
  await vi.waitFor(() => expect(cancelled).toBe(true));
  expect(storage.puts).toBe(0);
  expect(progress).not.toContain(100);
});

it('hydrates only verified embedded images and revokes Blob URLs on DOM change and destroy', async () => {
  const { book, body, pack } = fixture({ image: true });
  const remote = await module();
  await remote.downloadRemoteScripture(book, { fetcher: vi.fn(async () => response(body)) });
  const dom = new JSDOM(`<main>${pack.editions.vi.chapters[0].noi_dung}<img src="legacy.webp"></main>`);
  vi.stubGlobal('MutationObserver', dom.window.MutationObserver);
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:saved-scripture');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', vi.fn());
  const main = dom.window.document.querySelector('main')!;
  const action = remote.remoteScriptureImages(main);
  expect(main.querySelector('img')?.getAttribute('src')).toBe('blob:saved-scripture');
  expect(main.querySelector('img:last-child')?.getAttribute('src')).toBe('legacy.webp');
  expect(create).toHaveBeenCalledOnce();
  main.querySelector('img')?.remove();
  await vi.waitFor(() => expect(revoke).toHaveBeenCalledOnce());
  main.insertAdjacentHTML('beforeend', pack.editions.vi.chapters[0].noi_dung);
  await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  action.destroy();
  expect(revoke).toHaveBeenCalledTimes(2);
  expect(fetch).not.toHaveBeenCalled();
  dom.window.close();
});

it('commits and reopens a validated book when the iOS 15 Response.json static API is absent', async () => {
  const BrowserResponse = Response;
  class LegacyResponse extends BrowserResponse {}
  Object.defineProperty(LegacyResponse, 'json', { value: undefined });
  vi.stubGlobal('Response', LegacyResponse);
  const { book, body, pack } = fixture();
  const remote = await module();
  await expect(remote.downloadRemoteScripture(book, { fetcher: vi.fn(async () => response(body)) })).resolves.toEqual(pack);
  expect(await remote.isRemoteScriptureVersionSaved(book)).toBe(true);
  vi.resetModules();
  vi.stubGlobal('fetch', vi.fn());
  const reopened = await module();
  expect(await reopened.readSavedRemoteScripture(book)).toEqual(pack);
  expect(await reopened.isRemoteScriptureVersionSaved(book)).toBe(true);
  expect(fetch).not.toHaveBeenCalled();
});

it('falls back to media.quangtu.vn when /api/public-media returns 404 and remembers CDN for subsequent books in the same TTL', async () => {
  vi.stubGlobal('window', {});
  const first = fixture();
  const secondBase = fixture();
  secondBase.pack.id = 'test-scripture-2';
  secondBase.pack.editions.vi.article.id = 'test-scripture-2';
  secondBase.pack.editions.vi.chapters.forEach((c, idx) => { c.id = `test-scripture-2:${idx}`; c.bai_viet_id = 'test-scripture-2'; });
  secondBase.book.id = 'test-scripture-2';
  const second = finalize(secondBase.pack, secondBase.book);
  const books = [first.book, second.book];
  const catalog = { schemaVersion: 1, revision: hash(JSON.stringify(books)), updatedAt: '2099-01-01', books };
  const calls: string[] = [];
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith('/api/public-media/')) return new Response(null, { status: 404 });
    if (url === 'https://media.quangtu.vn/scriptures/catalog-v1.json') return response(JSON.stringify(catalog));
    if (url === `https://media.quangtu.vn/${first.book.key}`) return response(first.body);
    if (url === `https://media.quangtu.vn/${second.book.key}`) return response(second.body);
    return new Response(null, { status: 404 });
  });
  const remote = await module();
  expect(await remote.loadRemoteScriptureCatalog(fetcher)).toEqual(books);
  expect(await remote.downloadRemoteScripture(first.book, { fetcher })).toEqual(first.pack);
  expect(await remote.downloadRemoteScripture(second.book, { fetcher })).toEqual(second.pack);
  // Catalog tried public-media (404) -> CDN (200); both books went straight to CDN without extra 404s.
  expect(calls).toEqual([
    '/api/public-media/scriptures/catalog-v1.json',
    'https://media.quangtu.vn/scriptures/catalog-v1.json',
    `https://media.quangtu.vn/${first.book.key}`,
    `https://media.quangtu.vn/${second.book.key}`,
  ]);
});

it('falls back to media.quangtu.vn when WebView blocks /api/public-media with a CORS TypeError and reuses CDN for subsequent books', async () => {
  vi.stubGlobal('window', {});
  const first = fixture();
  const secondBase = fixture();
  secondBase.pack.id = 'test-scripture-cors-2';
  secondBase.pack.editions.vi.article.id = 'test-scripture-cors-2';
  secondBase.pack.editions.vi.chapters.forEach((c, idx) => { c.id = `test-scripture-cors-2:${idx}`; c.bai_viet_id = 'test-scripture-cors-2'; });
  secondBase.book.id = 'test-scripture-cors-2';
  const second = finalize(secondBase.pack, secondBase.book);
  const books = [first.book, second.book];
  const catalog = { schemaVersion: 1, revision: hash(JSON.stringify(books)), updatedAt: '2099-01-01', books };
  const calls: string[] = [];
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith('/api/public-media/')) throw new TypeError('Failed to fetch');
    if (url === 'https://media.quangtu.vn/scriptures/catalog-v1.json') return response(JSON.stringify(catalog));
    if (url === `https://media.quangtu.vn/${first.book.key}`) return response(first.body);
    if (url === `https://media.quangtu.vn/${second.book.key}`) return response(second.body);
    return new Response(null, { status: 404 });
  });
  const remote = await module();
  expect(await remote.loadRemoteScriptureCatalog(fetcher)).toEqual(books);
  expect(await remote.downloadRemoteScripture(first.book, { fetcher })).toEqual(first.pack);
  expect(await remote.downloadRemoteScripture(second.book, { fetcher })).toEqual(second.pack);
  expect(calls).toEqual([
    '/api/public-media/scriptures/catalog-v1.json',
    'https://media.quangtu.vn/scriptures/catalog-v1.json',
    `https://media.quangtu.vn/${first.book.key}`,
    `https://media.quangtu.vn/${second.book.key}`,
  ]);
});
