import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import type { ContentUpdateItem } from '../../src/lib/contracts/content-updates';
import type { RemoteScriptureBook, RemoteScripturePack } from '../../src/lib/contracts/remote-scriptures';

const io = vi.hoisted(() => ({
  cache: new Map<string, { bytes: Uint8Array; headers: [string, string][] }>(),
  saved: vi.fn(), save: vi.fn(), image: vi.fn(), remembered: vi.fn(), locale: 'vi' as 'vi' | 'en',
  remoteFetch: vi.fn((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init)),
}));
vi.mock('../../src/lib/browser/remote-scripture-cache', () => ({
  remoteScripturePublicUrl: (key: string) => `/api/public-media/${key}`,
  remoteScriptureCdnUrl: (key: string) => `https://media.quangtu.vn/${key}`,
  remoteScriptureFetch: io.remoteFetch,
  cacheRemoteScriptureAssets: async () => {},
  openRemoteScriptureCache: async () => ({
    match: async (key: string) => {
      const saved = io.cache.get(key);
      return saved ? new Response(new Uint8Array(saved.bytes).buffer, { headers: saved.headers }) : undefined;
    },
    put: async (key: string, response: Response) => {
      io.cache.set(key, { bytes: new Uint8Array(await response.arrayBuffer()), headers: [...response.headers] });
    },
  }),
}));
vi.mock('../../src/lib/browser/offline-content-packages', () => ({ savedContentItems: io.saved, saveContentPackage: io.save }));
vi.mock('../../src/lib/browser/session-cover', () => ({ saveCoverOffline: io.image, offlineImageRemoteSource: (source: string) => source }));
vi.mock('../../src/lib/browser/offline-books-sync', () => ({ rememberCompletedBook: io.remembered }));
vi.mock('../../src/lib/stores/locale.svelte', () => ({ detectDeviceLocale: () => io.locale }));
vi.mock('../../src/lib/browser/native-api', () => ({
  resolvePublicUpdateUrl: (source: string) => source, resolveRemoteUrl: (source: string) => source,
  isHtmlResponse: (response: Response) => response.headers.get('content-type')?.includes('text/html') ?? false,
}));
vi.mock('../../src/lib/browser/native-platform', () => ({ isNativeApp: () => false, nativePlatform: () => 'web' }));
vi.mock('../../src/lib/browser/pdf-book-transition', () => ({
  collectPdfBookTransitions: vi.fn(async () => []), isPdfBookTextReady: vi.fn(async () => false),
  retirePdfBookTransition: vi.fn(), assertPdfTransitionCurrent: vi.fn(),
}));

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
function fixture(index: number, english = false) {
  const id = `remote-test-${index}`;
  const article = { id, tieu_de: `KINH THỬ ${index}`, tom_tat: 'Bản Việt', noi_dung: '<h2>KINH VĂN</h2>',
    danh_muc: 'KINH PHẬT', tags: 'kinh', tac_gia: 'Việt dịch', anh_url: '', link_ngoai: '', noi_bat: 0,
    ngay_dang: '2026-12-03', has_muc_luc: 1, so_tap: 1, trang_thai: 'Hoàn thành', tap_tieu_de: ['PHẦN 1'],
    created_at: '2026-12-03', updated_at: '2026-12-03', pdf_url: '' };
  const chapter = { id: `${id}:0`, bai_viet_id: id, so_thu_tu: 0, tieu_de: 'PHẦN 1', tom_tat: '', noi_dung: '<p>Kinh văn nguyên bản.</p>' };
  const coverKey = `scriptures/covers/${'a'.repeat(64)}.webp`;
  const pack: RemoteScripturePack = { schemaVersion: 1, id, editions: { vi: { article, chapters: [chapter] } }, assets: [] };
  const editions: RemoteScriptureBook['editions'] = { vi: { title: article.tieu_de, author: article.tac_gia, summary: article.tom_tat, chapterCount: 1, coverKey } };
  if (english) {
    pack.editions.en = { article: { ...article, tieu_de: 'ROOT SUTRA ONE' },
      chapters: [{ ...chapter, id: `${id}:en:0`, tieu_de: 'SECTION ONE', noi_dung: '<p>English source.</p>' }] };
    editions.en = { title: 'ROOT SUTRA ONE', author: 'English translator', summary: 'English root text', chapterCount: 1, coverKey };
  }
  const body = JSON.stringify(pack), sha256 = hash(body);
  const book: RemoteScriptureBook = { id, sha256, bytes: Buffer.byteLength(body), key: `scriptures/packs/${sha256}.json`,
    publishedAt: '2026-12-03', updatedAt: '2026-12-03', editions };
  return { book, body, pack };
}
const legacyPdf: ContentUpdateItem = { kind: 'article', group: 'pdf', mode: 'shell', version: 'b'.repeat(64), row: { id: 'legacy-pdf', tieu_de: 'Existing PDF' } };

function server(fixtures = [fixture(1, true), fixture(2)], legacy: ContentUpdateItem[] = []) {
  const books = fixtures.map(value => value.book);
  const errors = new Set<string>();
  const requests: string[] = [];
  const catalog = { schemaVersion: 1, revision: hash(JSON.stringify(books)), updatedAt: '2099-01-01', books };
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const source = String(input);
    requests.push(source);
    if (source.endsWith('scriptures/catalog-v1.json')) return Response.json(catalog);
    const fixture = fixtures.find(value => source.endsWith(value.book.key));
    if (fixture) return errors.has(fixture.book.id) ? new Response('Unavailable', { status: 503 }) : new Response(fixture.body, { headers: { 'content-type': 'application/json' } });
    if (source.startsWith('/api/content-updates') && !source.includes('action=')) return Response.json({ items: legacy, articlesNext: null, talksNext: null });
    throw new Error(`Unexpected request ${init?.method ?? 'GET'} ${source}`);
  });
  return { fixtures, books, catalog, fetcher, requests, errors };
}

beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks(); io.cache.clear(); io.saved.mockResolvedValue([]); io.save.mockResolvedValue(undefined); io.locale = 'vi';
  vi.stubGlobal('window', {}); vi.stubGlobal('navigator', { onLine: true });
});
afterEach(() => vi.unstubAllGlobals());

it('adds every missing R2 scripture to manual updates with exact pack sizes and no D1 estimate, body, cover HEAD or download before confirmation', async () => {
  const duplicate = fixture(1, true);
  const legacyDuplicate: ContentUpdateItem = { kind: 'article', group: 'scripture', mode: 'full', version: duplicate.book.sha256,
    row: { id: duplicate.book.id, tieu_de: 'Duplicate legacy listing' } };
  const source = server([duplicate, fixture(2)], [legacyPdf, legacyDuplicate]);
  const { checkContentUpdates } = await import('../../src/lib/browser/content-update-client');
  const plan = await checkContentUpdates(new AbortController().signal, source.fetcher);
  expect(plan.items.map(item => item.row.id)).toEqual([legacyPdf.row.id, ...source.books.map(book => book.id)]);
  expect(plan.items.filter(item => item.group === 'scripture')).toHaveLength(2);
  expect(plan.remoteScriptures).toEqual(source.books);
  expect(plan.sizes).toEqual(source.books.map(book => ({ id: book.id, bytes: book.bytes, chapters: 1, illustrated: false })));
  expect(plan.bytes).toBe(Buffer.byteLength(JSON.stringify([legacyPdf])) + source.books.reduce((total, book) => total + book.bytes, 0));
  expect(source.requests).toHaveLength(2);
  expect(source.requests.every(url => !url.includes('action=') && !url.includes('/packs/'))).toBe(true);
  expect(io.save).not.toHaveBeenCalled(); expect(io.image).not.toHaveBeenCalled();
});

it('does not inspect or fetch R2 during the automatic books-only check', async () => {
  const source = server(undefined, [legacyPdf]);
  const { checkContentUpdates } = await import('../../src/lib/browser/content-update-client');
  const plan = await checkContentUpdates(new AbortController().signal, source.fetcher, undefined, true);
  expect(plan.items).toEqual([legacyPdf]);
  expect(plan.remoteScriptures).toBeUndefined();
  expect(source.requests).toHaveLength(1);
  expect(source.requests[0]).toContain('talksDone=1');
  expect(source.requests[0]).not.toContain('scriptures/');
  expect(io.cache.size).toBe(0);
});

it('shares per-book and homepage commits, skipping an already downloaded version in a previously confirmed plan', async () => {
  const source = server();
  const client = await import('../../src/lib/browser/content-update-client');
  const remote = await import('../../src/lib/browser/remote-scriptures');
  const signal = new AbortController().signal;
  const plan = await client.checkContentUpdates(signal, source.fetcher);
  await remote.downloadRemoteScripture(source.books[0], { fetcher: source.fetcher });
  expect(await remote.isRemoteScriptureVersionSaved(source.books[0])).toBe(true);
  expect(await client.downloadContentUpdates(plan, signal, vi.fn(), source.fetcher)).toEqual({ completed: 2, failed: [] });
  expect(source.requests.filter(url => url.includes('/packs/'))).toHaveLength(2);
  expect(await remote.readSavedRemoteScripture(source.books[1])).toEqual(source.fixtures[1].pack);
  expect((await client.checkContentUpdates(signal, source.fetcher)).items).toEqual([]);
  expect(io.save).not.toHaveBeenCalled(); expect(io.remembered).not.toHaveBeenCalled(); expect(io.image).not.toHaveBeenCalled();
});

it('retries only failed R2 books and reports English titles without claiming a missing English edition', async () => {
  io.locale = 'en';
  const source = server(); source.errors.add(source.books[1].id);
  const client = await import('../../src/lib/browser/content-update-client');
  const remote = await import('../../src/lib/browser/remote-scriptures');
  const signal = new AbortController().signal;
  const plan = await client.checkContentUpdates(signal, source.fetcher);
  const progress: string[] = [];
  const result = await client.downloadContentUpdates(plan, signal, value => progress.push(value.title), source.fetcher);
  expect(result).toEqual({ completed: 1, failed: ['Sutras · full content'] });
  expect(progress).toContain('ROOT SUTRA ONE');
  expect(progress.every(title => !title.includes('KINH') && !title.includes('THỬ'))).toBe(true);
  expect(remote.hasRemoteScriptureEnglish(source.books[1].id)).toBe(false);
  expect(await remote.isRemoteScriptureVersionSaved(source.books[0])).toBe(true);
  expect(await remote.isRemoteScriptureVersionSaved(source.books[1])).toBe(false);
  source.errors.clear();
  const retry = await client.checkContentUpdates(signal, source.fetcher);
  expect(retry.items.map(item => item.row.id)).toEqual([source.books[1].id]);
  expect(await client.downloadContentUpdates(retry, signal, vi.fn(), source.fetcher)).toEqual({ completed: 1, failed: [] });
  expect(source.requests.filter(url => url.endsWith(source.books[0].key))).toHaveLength(1);
});

it('keeps completed per-book commits when a later R2 transfer is aborted', async () => {
  const source = server();
  const client = await import('../../src/lib/browser/content-update-client');
  const remote = await import('../../src/lib/browser/remote-scriptures');
  const controller = new AbortController();
  const plan = await client.checkContentUpdates(controller.signal, source.fetcher);
  let secondStarted = false;
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith(source.books[1].key)) {
      secondStarted = true;
      return new Response(new ReadableStream({ start(stream) { stream.enqueue(new Uint8Array([123])); } }), { headers: { 'content-type': 'application/json' } });
    }
    return source.fetcher(input, init);
  });
  const pending = client.downloadContentUpdates(plan, controller.signal, vi.fn(), fetcher);
  const rejected = expect(pending).rejects.toThrow('stop update');
  await vi.waitFor(() => expect(secondStarted).toBe(true));
  controller.abort(new Error('stop update'));
  await rejected;
  expect(await remote.isRemoteScriptureVersionSaved(source.books[0])).toBe(true);
  expect(await remote.isRemoteScriptureVersionSaved(source.books[1])).toBe(false);
  expect(await remote.readSavedRemoteScripture(source.books[0])).toEqual(source.fixtures[0].pack);
  expect(io.save).not.toHaveBeenCalled();
});

it('uses streaming remoteScriptureFetch instead of window.fetch when homepage update omits custom fetcher', async () => {
  const source = server([fixture(1)]);
  vi.stubGlobal('fetch', source.fetcher);
  io.remoteFetch.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => source.fetcher(input, init));
  const client = await import('../../src/lib/browser/content-update-client');
  const signal = new AbortController().signal;
  const plan = await client.checkContentUpdates(signal);
  io.remoteFetch.mockClear();
  const result = await client.downloadContentUpdates(plan, signal, vi.fn());
  expect(result).toEqual({ completed: 1, failed: [] });
  expect(io.remoteFetch).toHaveBeenCalledOnce();
});
