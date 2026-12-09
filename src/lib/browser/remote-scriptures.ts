import seed from '$lib/data/remote-scriptures-catalog.json';
import type {
  RemoteScriptureBook, RemoteScriptureCatalog, RemoteScriptureEdition,
  RemoteScriptureLocale, RemoteScripturePack, RemoteScriptureProgress,
} from '$lib/contracts/remote-scriptures';
import { cacheRemoteScriptureAssets, openRemoteScriptureCache, remoteScriptureCdnUrl, remoteScriptureFetch, remoteScripturePublicUrl } from './remote-scripture-cache';

export type {
  RemoteScriptureBook, RemoteScriptureCatalog, RemoteScriptureChapter, RemoteScriptureEdition,
  RemoteScriptureEditionMeta, RemoteScriptureLocale, RemoteScripturePack, RemoteScriptureProgress,
} from '$lib/contracts/remote-scriptures';

const CATALOG_KEY = 'scriptures/catalog-v1.json';
const CACHE_ORIGIN = 'https://tutam-cache.local/';
const CATALOG_TTL = 15 * 60_000;
const MAX_PACK_BYTES = 32 * 1024 * 1024;
const SHA = /^[a-f0-9]{64}$/u;
const COVER = /^scriptures\/covers\/[a-f0-9]{64}\.webp$/u;
const IMAGE = /^scriptures\/images\/[a-f0-9]{64}\.webp$/u;
const object = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const text = (value: unknown): value is string => typeof value === 'string';
const key = (value: string) => CACHE_ORIGIN + value;
const descriptorKey = (book: RemoteScriptureBook) => JSON.stringify([book.id, book.sha256, book.bytes,
  book.editions.vi.title, book.editions.vi.chapterCount, book.editions.en?.title ?? null, book.editions.en?.chapterCount ?? null]);
const failure = (code: string) => new Error(`remote_scripture_${code}`);
function checkAbort(signal?: AbortSignal): void {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
}
async function digest(bytes: Uint8Array): Promise<string> {
  const value = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer);
  return [...new Uint8Array(value)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
function validBook(value: unknown): value is RemoteScriptureBook {
  if (!object(value) || !text(value.id) || !/^[\w-]{1,160}$/u.test(value.id)
    || !text(value.sha256) || !SHA.test(value.sha256) || value.key !== `scriptures/packs/${value.sha256}.json`
    || !Number.isSafeInteger(value.bytes) || Number(value.bytes) <= 0 || Number(value.bytes) > MAX_PACK_BYTES
    || !text(value.publishedAt) || !text(value.updatedAt) || !object(value.editions) || !value.editions.vi) return false;
  return Object.entries(value.editions).every(([locale, meta]) => ['vi', 'en'].includes(locale) && object(meta)
    && text(meta.title) && Boolean(meta.title.trim()) && text(meta.author) && text(meta.summary)
    && Number.isSafeInteger(meta.chapterCount) && Number(meta.chapterCount) > 0 && Number(meta.chapterCount) <= 10_000
    && text(meta.coverKey) && COVER.test(meta.coverKey));
}
function validCatalog(value: unknown): value is RemoteScriptureCatalog {
  return object(value) && value.schemaVersion === 1 && text(value.revision) && SHA.test(value.revision)
    && text(value.updatedAt) && Array.isArray(value.books) && value.books.length <= 2000
    && value.books.every(validBook) && new Set(value.books.map(book => book.id)).size === value.books.length;
}
function newerCachedCatalog(candidate: RemoteScriptureCatalog): boolean {
  if (candidate.revision === catalog.revision) return true;
  const incomingDate = Date.parse(candidate.updatedAt), knownDate = Date.parse(catalog.updatedAt);
  if (!Number.isFinite(incomingDate) || incomingDate < knownDate) return false;
  const incoming = new Map(candidate.books.map(book => [book.id, book]));
  if (catalog.books.some(book => incoming.has(book.id)
    && (Date.parse(incoming.get(book.id)!.updatedAt) || 0) < (Date.parse(book.updatedAt) || 0))) return false;
  if (incomingDate > knownDate) return true;
  // Cùng ngày nhưng thiếu mục/bản mới hơn của seed thì không để cache cũ thay thế.
  if (catalog.books.some(book => !incoming.has(book.id))) return false;
  return candidate.books.some(book => {
    const known = catalog.books.find(item => item.id === book.id);
    return !known || (Date.parse(book.updatedAt) || 0) > (Date.parse(known.updatedAt) || 0);
  });
}
let catalog: RemoteScriptureCatalog = validCatalog(seed) ? seed : { schemaVersion: 1, revision: '0'.repeat(64), updatedAt: '', books: [] };
let catalogCheckedAt = 0;
let catalogRequest: Promise<void> | null = null;
let preferCdnUntil = 0;

function isMissingPublicMediaRoute(response: Response): boolean {
  return response.status === 404 || (response.headers.get('content-type')?.toLowerCase().includes('text/html') ?? false);
}

async function fetchRemoteScriptureResource(
  resourceKey: string,
  init: RequestInit,
  customFetcher?: typeof fetch,
): Promise<Response> {
  const activeFetcher = customFetcher ?? remoteScriptureFetch;
  const publicUrl = remoteScripturePublicUrl(resourceKey);
  const cdnUrl = remoteScriptureCdnUrl(resourceKey);
  const preferCdn = Date.now() < preferCdnUntil;
  const first = preferCdn ? cdnUrl : publicUrl;
  const second = preferCdn ? publicUrl : cdnUrl;
  const hasFallback = first !== second;

  let response: Response;
  try {
    response = await activeFetcher(first, init);
  } catch (error) {
    if (init.signal?.aborted || !hasFallback) throw error;
    preferCdnUntil = preferCdn ? 0 : Date.now() + CATALOG_TTL;
    return activeFetcher(second, init);
  }

  if (init.signal?.aborted || !hasFallback) return response;
  if (!preferCdn && isMissingPublicMediaRoute(response)) {
    await response.body?.cancel().catch(() => undefined);
    preferCdnUntil = Date.now() + CATALOG_TTL;
    return activeFetcher(second, init);
  }
  if (preferCdn && (response.status === 404 || response.status >= 500 || isMissingPublicMediaRoute(response))) {
    await response.body?.cancel().catch(() => undefined);
    preferCdnUntil = 0;
    return activeFetcher(second, init);
  }
  return response;
}

function waitFor<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  checkAbort(signal);
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/** Metadata nhỏ được kiểm theo TTL; không tải toàn văn khi mở danh mục. */
export async function loadRemoteScriptureCatalog(fetcher?: typeof fetch, signal?: AbortSignal): Promise<RemoteScriptureBook[]> {
  checkAbort(signal);
  if (typeof window === 'undefined') return catalog.books;
  if (catalogRequest) { await waitFor(catalogRequest, signal); return catalog.books; }
  if (catalogCheckedAt && Date.now() - catalogCheckedAt < CATALOG_TTL) return catalog.books;
  catalogRequest = (async () => {
    let cache: Awaited<ReturnType<typeof openRemoteScriptureCache>> | undefined;
    try {
      cache = await openRemoteScriptureCache();
      const saved = await cache.match(key(CATALOG_KEY));
      if (saved) {
        const bytes = await boundedBytes(saved, 2 * 1024 * 1024);
        const candidate: unknown = JSON.parse(new TextDecoder().decode(bytes));
        if (validCatalog(candidate) && await digest(new TextEncoder().encode(JSON.stringify(candidate.books))) === candidate.revision
          && newerCachedCatalog(candidate)) catalog = candidate;
      }
    } catch { /* Seed vẫn mở được khi kho ngoại tuyến bị chặn hoặc hỏng. */ }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetchRemoteScriptureResource(CATALOG_KEY, {
        signal: controller.signal, credentials: 'omit', cache: 'no-cache', headers: { accept: 'application/json' },
      }, fetcher);
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
        await response.body?.cancel(); return;
      }
      const bytes = await boundedBytes(response, 2 * 1024 * 1024, controller.signal);
      const candidate: unknown = JSON.parse(new TextDecoder().decode(bytes));
      if (!validCatalog(candidate) || await digest(new TextEncoder().encode(JSON.stringify(candidate.books))) !== candidate.revision) return;
      catalog = candidate;
      await cache?.put(key(CATALOG_KEY), new Response(bytes.buffer, { headers: { 'content-type': 'application/json' } }));
    } catch { /* Giữ nguyên catalog đã biết khi mạng lỗi; không xóa gói đã tải. */ }
    finally { clearTimeout(timeout); }
  })().finally(() => { catalogCheckedAt = Date.now(); catalogRequest = null; });
  await waitFor(catalogRequest, signal);
  return catalog.books;
}

export function getRemoteScriptureBook(id: string): RemoteScriptureBook | null {
  return catalog.books.find(book => book.id === id) ?? null;
}

export interface DownloadedRemoteScriptureInfo {
  id: string;
  title: string;
  bytes: number;
}

/** Liệt kê các bộ kinh remote hiện đang được lưu ngoại tuyến trong CacheStorage. */
export async function listDownloadedRemoteScriptures(locale: RemoteScriptureLocale = 'vi'): Promise<DownloadedRemoteScriptureInfo[]> {
  if (typeof window === 'undefined') return [];
  try {
    const cache = await openRemoteScriptureCache();
    const results: DownloadedRemoteScriptureInfo[] = [];
    for (const book of catalog.books) {
      const matched = await cache.match(key(book.key));
      if (!matched) continue;
      const meta = locale === 'en' && book.editions.en ? book.editions.en : book.editions.vi;
      results.push({ id: book.id, title: meta.title, bytes: book.bytes });
    }
    return results;
  } catch {
    return [];
  }
}

/** Xóa gói bộ kinh remote đã tải khỏi CacheStorage cục bộ, không đụng dữ liệu cố định. */
export async function deleteDownloadedRemoteScripture(bookId: string): Promise<void> {
  if (typeof window === 'undefined') return;
  const book = getRemoteScriptureBook(bookId);
  if (!book) return;
  const cache = await openRemoteScriptureCache();
  await cache.delete(key(book.key));
}
export function hasRemoteScriptureEnglish(id: string): boolean {
  return Boolean(getRemoteScriptureBook(id)?.editions.en);
}
/** Hai bản kinh có cấu trúc chương khác nhau phải giữ tiến độ độc lập. */
export function remoteScriptureProgressId(id: string, locale: RemoteScriptureLocale): string {
  return getRemoteScriptureBook(id) ? `${id}:${locale}` : id;
}
export function remoteScriptureImageUrl(assetKey: string): string {
  if (!COVER.test(assetKey) && !IMAGE.test(assetKey)) return '';
  return savedAssetUrl(assetKey) ?? remoteScripturePublicUrl(assetKey);
}
export function selectRemoteScriptureEdition(pack: RemoteScripturePack, locale: RemoteScriptureLocale): RemoteScriptureEdition | null {
  return pack.editions[locale] ?? null;
}

const packAssets = new WeakMap<RemoteScripturePack, Map<string, Uint8Array>>();
const assets = new Map<string, Uint8Array>();
const assetUrls = new Map<string, { url: string; bytes: number }>();
function savedAssetUrl(assetKey: string): string | null {
  const current = assetUrls.get(assetKey);
  if (current) { assetUrls.delete(assetKey); assetUrls.set(assetKey, current); return current.url; }
  const hash = /\/([a-f0-9]{64})\.webp$/u.exec(assetKey)?.[1];
  const bytes = hash ? assets.get(hash) : undefined;
  if (!bytes || bytes.byteLength > 8 * 1024 * 1024 || typeof URL.createObjectURL !== 'function') return null;
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes).buffer], { type: 'image/webp' }));
  assetUrls.set(assetKey, { url, bytes: bytes.byteLength });
  let total = [...assetUrls.values()].reduce((sum, value) => sum + value.bytes, 0);
  // Cùng giới hạn kho bìa trong phiên; gói gốc vẫn còn để tạo lại URL khi cần.
  for (const [key, value] of assetUrls) {
    if (assetUrls.size <= 24 && total <= 8 * 1024 * 1024) break;
    if (key === assetKey) continue;
    URL.revokeObjectURL(value.url);
    assetUrls.delete(key);
    total -= value.bytes;
  }
  return url;
}
const assetListeners = new Set<() => void>();
const savedPacks = new Map<string, RemoteScripturePack>();
const savedReads = new Map<string, Promise<RemoteScripturePack | null>>();
const exactReads = new Map<string, Promise<RemoteScripturePack | null>>();
const committedBooks = new Map<string, RemoteScriptureBook>();
const committedKey = (id: string) => key(`scriptures/saved/${encodeURIComponent(id)}.json`);
function safeHtml(value: unknown, imageHashes: Set<string>): value is string {
  if (!text(value) || /<(?:script|iframe|object|embed|style|link|meta|svg|math)\b|(?:^|[\s/])(?:on\w+|srcdoc)\s*=/iu.test(value)) return false;
  for (const match of value.matchAll(/<img\b[^>]*>/giu)) {
    const hash = /\bremote-scripture-asset-([a-f0-9]{64})\b/u.exec(match[0])?.[1];
    if (!hash || !imageHashes.has(hash) || /(?:^|[\s/])(?:src|srcset)\s*=/iu.test(match[0])) return false;
  }
  return !/\b(?:href|src)\s*=\s*["']?\s*(?:javascript|data):/iu.test(value);
}
async function validatePack(bytes: Uint8Array, book: RemoteScriptureBook): Promise<RemoteScripturePack> {
  if (bytes.byteLength !== book.bytes || await digest(bytes) !== book.sha256) throw failure('integrity');
  const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!object(value) || value.schemaVersion !== 1 || value.id !== book.id || !object(value.editions)
    || !value.editions.vi || !Array.isArray(value.assets) || value.assets.length > 500) throw failure('invalid_pack');
  const decoded = new Map<string, Uint8Array>();
  for (const asset of value.assets) {
    if (!object(asset) || asset.contentType !== 'image/webp' || !text(asset.sha256) || !SHA.test(asset.sha256)
      || (asset.key !== `scriptures/images/${asset.sha256}.webp` && asset.key !== `scriptures/covers/${asset.sha256}.webp`) || !text(asset.base64)
      || asset.base64.length > 24 * 1024 * 1024 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(asset.base64)
      || decoded.has(asset.sha256)) throw failure('invalid_asset');
    const binary = atob(asset.base64);
    const data = Uint8Array.from(binary, character => character.charCodeAt(0));
    if (data.length < 12 || new TextDecoder().decode(data.subarray(0, 4)) !== 'RIFF'
      || new TextDecoder().decode(data.subarray(8, 12)) !== 'WEBP' || await digest(data) !== asset.sha256) throw failure('invalid_asset');
    decoded.set(asset.sha256, data);
  }
  const imageHashes = new Set(decoded.keys());
  if (Object.keys(value.editions).some(locale => !['vi', 'en'].includes(locale))
    || Boolean(value.editions.en) !== Boolean(book.editions.en)) throw failure('invalid_edition');
  for (const locale of ['vi', 'en'] as const) {
    const edition = value.editions[locale];
    const metadata = book.editions[locale];
    if (!edition && !metadata) continue;
    if (!object(edition) || !metadata || !object(edition.article) || !Array.isArray(edition.chapters)
      || edition.article.id !== book.id || edition.article.tieu_de !== metadata.title
      || edition.article.so_tap !== metadata.chapterCount || edition.article.trang_thai !== 'Hoàn thành'
      || !safeHtml(edition.article.noi_dung, imageHashes) || edition.chapters.length !== metadata.chapterCount) throw failure('invalid_edition');
    const ids = new Set<string>();
    for (let index = 0; index < edition.chapters.length; index++) {
      const chapter = edition.chapters[index];
      if (!object(chapter) || !['string', 'number'].includes(typeof chapter.id) || !String(chapter.id)
        || ids.has(String(chapter.id)) || chapter.bai_viet_id !== book.id || chapter.so_thu_tu !== index
        || !text(chapter.tieu_de) || !chapter.tieu_de.trim() || !text(chapter.tom_tat)
        || !safeHtml(chapter.noi_dung, imageHashes) || !chapter.noi_dung.trim() || chapter.noi_dung.length > 500_000) throw failure('invalid_chapter');
      ids.add(String(chapter.id));
    }
  }
  const pack = value as unknown as RemoteScripturePack;
  packAssets.set(pack, decoded);
  return pack;
}
function rememberSaved(book: RemoteScriptureBook, pack: RemoteScripturePack): RemoteScripturePack {
  savedPacks.set(book.sha256, pack);
  for (const [hash, bytes] of packAssets.get(pack) ?? []) assets.set(hash, bytes);
  for (const listener of assetListeners) listener();
  return pack;
}

function readPackVersion(book: RemoteScriptureBook): Promise<RemoteScripturePack | null> {
  const memory = savedPacks.get(book.sha256);
  if (memory) {
    const consistent = memory.id === book.id && Boolean(memory.editions.en) === Boolean(book.editions.en)
      && (['vi', 'en'] as const).every(locale => {
        const edition = memory.editions[locale], metadata = book.editions[locale];
        return !edition && !metadata || Boolean(edition && metadata && edition.article.tieu_de === metadata.title
          && edition.article.so_tap === metadata.chapterCount && edition.chapters.length === metadata.chapterCount);
      });
    return Promise.resolve(consistent ? memory : null);
  }
  const descriptor = descriptorKey(book);
  const current = exactReads.get(descriptor);
  if (current) return current;
  const pending = (async () => {
    try {
      const cache = await openRemoteScriptureCache();
      const response = await cache.match(key(book.key));
      if (!response) return null;
      const bytes = await boundedBytes(response, book.bytes);
      return await validatePack(bytes, book);
    } catch { return null; }
  })().finally(() => exactReads.delete(descriptor));
  exactReads.set(descriptor, pending);
  return pending;
}

/** Chỉ đọc bản đã commit; manifest mới không làm mất quyền đọc bản tốt trước đó. */
export function readSavedRemoteScripture(book: RemoteScriptureBook): Promise<RemoteScripturePack | null> {
  if (!validBook(book)) return Promise.reject(failure('invalid_book'));
  const current = savedReads.get(book.id);
  if (current) return current;
  const pending = (async () => {
    try {
      let committed = committedBooks.get(book.id);
      if (!committed) {
        const cache = await openRemoteScriptureCache();
        const response = await cache.match(committedKey(book.id));
        if (!response) return null;
        const candidate: unknown = JSON.parse(new TextDecoder().decode(await boundedBytes(response, 64 * 1024)));
        if (!validBook(candidate) || candidate.id !== book.id) return null;
        committed = candidate;
      }
      const pack = await readPackVersion(committed);
      // Một commit mới có thể hoàn tất trong khi IDB đang trả blob cũ.
      const latest = committedBooks.get(book.id);
      if (latest && latest.sha256 !== committed.sha256) {
        const latestPack = await readPackVersion(latest);
        return latestPack ? rememberSaved(latest, latestPack) : null;
      }
      if (!pack) {
        if (committedBooks.get(book.id)?.sha256 === committed.sha256) committedBooks.delete(book.id);
        return null;
      }
      committedBooks.set(book.id, committed);
      return rememberSaved(committed, pack);
    } catch { return null; }
  })().finally(() => savedReads.delete(book.id));
  savedReads.set(book.id, pending);
  return pending;
}

/** Chỉ xem con trỏ commit và sự tồn tại blob; không giải mã toàn văn khi kiểm tra cập nhật. */
export async function isRemoteScriptureVersionSaved(book: RemoteScriptureBook): Promise<boolean> {
  if (!validBook(book)) return false;
  try {
    const cache = await openRemoteScriptureCache();
    const pointer = await cache.match(committedKey(book.id));
    if (!pointer) return false;
    const candidate: unknown = JSON.parse(new TextDecoder().decode(await boundedBytes(pointer, 64 * 1024)));
    if (!validBook(candidate) || descriptorKey(candidate) !== descriptorKey(book)) return false;
    const raw = await cache.match(key(book.key));
    if (!raw) return false;
    const sha = raw.headers.get('x-tutam-scripture-sha256'), size = raw.headers.get('x-tutam-scripture-bytes');
    void raw.body?.cancel().catch(() => undefined);
    return (!sha || sha === book.sha256) && (!size || Number(size) === book.bytes);
  } catch { return false; }
}

async function commitBook(cache: Awaited<ReturnType<typeof openRemoteScriptureCache>>, book: RemoteScriptureBook, pack: RemoteScripturePack): Promise<RemoteScripturePack> {
  if (committedBooks.get(book.id)?.sha256 !== book.sha256) {
    // Con trỏ nhỏ thay nguyên tử sau khi blob hợp lệ đã lưu; quota không xóa bản tốt cũ.
    const decoded = packAssets.get(pack);
    await cacheRemoteScriptureAssets(pack.assets.flatMap(asset => {
      const bytes = decoded?.get(asset.sha256);
      return bytes ? [{ key: asset.key, bytes }] : [];
    }));
    await cache.put(committedKey(book.id), new Response(JSON.stringify(book), { headers: { 'content-type': 'application/json' } }));
    committedBooks.set(book.id, book);
  }
  return rememberSaved(book, pack);
}

async function boundedBytes(response: Response, maximum: number, signal?: AbortSignal, progress?: (received: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  checkAbort(signal);
  if (Number(response.headers.get('content-length')) > maximum) { await response.body?.cancel(); throw failure('size'); }
  const reader = response.body?.getReader();
  if (!reader) throw failure('empty_response');
  const chunks: Uint8Array[] = [];
  let size = 0;
  const abort = () => { void reader.cancel(signal?.reason).catch(() => undefined); };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    for (;;) {
      checkAbort(signal);
      const chunk = await reader.read();
      checkAbort(signal);
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maximum) throw failure('size');
      chunks.push(chunk.value);
      progress?.(size);
    }
  } catch (error) { await reader.cancel().catch(() => undefined); throw error; }
  finally { signal?.removeEventListener('abort', abort); reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

interface DownloadOptions { signal?: AbortSignal; onProgress?: (progress: RemoteScriptureProgress) => void; fetcher?: typeof fetch; }
interface Subscriber { resolve: (pack: RemoteScripturePack) => void; reject: (error: unknown) => void; progress?: DownloadOptions['onProgress']; cleanup: () => void; }
interface DownloadJob { controller: AbortController; subscribers: Set<Subscriber>; progress: RemoteScriptureProgress; }
const downloads = new Map<string, DownloadJob>();
function publish(job: DownloadJob, receivedBytes: number, complete = false) {
  job.progress = { receivedBytes, totalBytes: job.progress.totalBytes,
    percent: complete ? 100 : Math.min(99, Math.floor(receivedBytes / job.progress.totalBytes * 100)) };
  for (const subscriber of job.subscribers) {
    try { subscriber.progress?.(job.progress); } catch { /* Lỗi render của một caller không hủy lượt tải dùng chung. */ }
  }
}

/** Một lượt tải/gói; hủy một màn hình không hủy lượt tải của caller khác. */
export function downloadRemoteScripture(book: RemoteScriptureBook, options: DownloadOptions = {}): Promise<RemoteScripturePack> {
  if (options.signal?.aborted) return Promise.reject(options.signal.reason ?? new DOMException('Aborted', 'AbortError'));
  if (!validBook(book)) return Promise.reject(failure('invalid_book'));
  const descriptor = descriptorKey(book);
  let job = downloads.get(descriptor);
  if (!job || job.controller.signal.aborted) {
    const controller = new AbortController();
    const created: DownloadJob = { controller, subscribers: new Set(),
      progress: { receivedBytes: 0, totalBytes: book.bytes, percent: 0 } };
    job = created;
    downloads.set(descriptor, created);
    const pending = Promise.resolve().then(async () => {
      const saved = await readPackVersion(book);
      checkAbort(controller.signal);
      const cache = await openRemoteScriptureCache();
      if (saved) {
        const pack = await commitBook(cache, book, saved);
        checkAbort(controller.signal);
        publish(created, book.bytes, true);
        return pack;
      }
      const quota = typeof navigator !== 'undefined' ? await navigator.storage?.estimate?.().catch(() => undefined) : undefined;
      if (quota?.quota && quota.quota - (quota.usage ?? 0) < book.bytes * 1.1) throw failure('storage_full');
      checkAbort(controller.signal);
      const timer = setTimeout(() => controller.abort(new DOMException('Download timed out', 'TimeoutError')), 120_000);
      try {
        const response = await fetchRemoteScriptureResource(book.key, {
          signal: controller.signal, credentials: 'omit', cache: 'force-cache', headers: { accept: 'application/json' },
        }, options.fetcher);
        if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
          await response.body?.cancel(); throw failure('download_failed');
        }
        const bytes = await boundedBytes(response, book.bytes, controller.signal, received => publish(created, received));
        const pack = await validatePack(bytes, book);
        checkAbort(controller.signal);
        // Một Cache.put nguyên tử giữ bản cũ khi quota hoặc quá trình ghi thất bại.
        await cache.put(key(book.key), new Response(bytes.buffer, { headers: { 'content-type': 'application/json',
          'x-tutam-scripture-sha256': book.sha256, 'x-tutam-scripture-bytes': String(book.bytes) } }));
        checkAbort(controller.signal);
        await commitBook(cache, book, pack);
        checkAbort(controller.signal);
        publish(created, book.bytes, true);
        return pack;
      } finally { clearTimeout(timer); }
    });
    pending.then(pack => {
      // Xóa trước khi resolve: caller mở lại ngay không thể tham gia job đã hoàn tất.
      if (downloads.get(descriptor) === created) downloads.delete(descriptor);
      for (const subscriber of created.subscribers) { subscriber.cleanup(); subscriber.resolve(pack); }
    }, error => {
      if (downloads.get(descriptor) === created) downloads.delete(descriptor);
      for (const subscriber of created.subscribers) { subscriber.cleanup(); subscriber.reject(error); }
    });
  }
  const joined = job;
  return new Promise((resolve, reject) => {
    const abort = () => {
      joined.subscribers.delete(subscriber);
      subscriber.cleanup();
      reject(options.signal?.reason ?? new DOMException('Aborted', 'AbortError'));
      if (!joined.subscribers.size) joined.controller.abort(options.signal?.reason);
    };
    const subscriber: Subscriber = { resolve, reject, progress: options.onProgress,
      cleanup: () => options.signal?.removeEventListener('abort', abort) };
    joined.subscribers.add(subscriber);
    options.signal?.addEventListener('abort', abort, { once: true });
    try { options.onProgress?.(joined.progress); } catch { /* Caller tự sở hữu lỗi render. */ }
    if (options.signal?.aborted) abort();
  });
}

/** Ảnh phụ lục chỉ lấy từ gói đã xác minh, không gắn URL mạng vào HTML. */
export function remoteScriptureImages(node: HTMLElement) {
  const active = new Map<HTMLImageElement, { hash: string; url: string }>();
  let destroyed = false;
  let queued = false;
  const scan = () => {
    queued = false;
    if (destroyed) return;
    for (const [image, value] of active) {
      if (!node.contains(image) || !image.classList.contains(`remote-scripture-asset-${value.hash}`)) {
        URL.revokeObjectURL(value.url);
        if (image.getAttribute('src') === value.url) image.removeAttribute('src');
        active.delete(image);
      }
    }
    for (const image of node.querySelectorAll<HTMLImageElement>('img[class*="remote-scripture-asset-"]')) {
      const hash = [...image.classList].map(value => /^remote-scripture-asset-([a-f0-9]{64})$/u.exec(value)?.[1]).find(Boolean);
      const bytes = hash ? assets.get(hash) : undefined;
      if (!hash || !bytes || active.has(image) || typeof URL.createObjectURL !== 'function') continue;
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes).buffer], { type: 'image/webp' }));
      active.set(image, { hash, url });
      image.src = url;
    }
  };
  const schedule = () => { if (!queued && !destroyed) { queued = true; queueMicrotask(scan); } };
  const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(schedule);
  observer?.observe(node, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  assetListeners.add(schedule);
  scan();
  return { update: schedule, destroy() {
    destroyed = true;
    observer?.disconnect();
    assetListeners.delete(schedule);
    for (const [image, value] of active) {
      URL.revokeObjectURL(value.url);
      if (image.getAttribute('src') === value.url) image.removeAttribute('src');
    }
    active.clear();
  } };
}
