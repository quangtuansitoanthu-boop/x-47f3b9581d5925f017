import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentUpdateItem } from '../../src/lib/contracts/content-updates';
import bundledArticles from '../../src/lib/data/offline-bundled-articles.json';
import { contentVersion } from '../../src/lib/domain/content-update-model';

const mocks = vi.hoisted(() => ({ saved: vi.fn(), save: vi.fn(), image: vi.fn(), book: vi.fn() }));
const legacyBundle = vi.hoisted(() => ({ id: 'legacy-bundle', tieu_de: 'Tên album cũ' }));
const legacyCoverBundle = vi.hoisted(() => ({
  id: 'pt_1781800562343', tieu_de: 'Tên album có bìa cục bộ',
  anh_dai_dien: 'covers/niem-phat-thap-yeu-phap-thoai.webp#pos=53%25%2014%25',
}));
const recordedBundle = vi.hoisted(() => ({
  id: 'recorded-bundle', tieu_de: 'Tên trong bộ cài', bundled_content_version: 'c'.repeat(64),
}));
vi.mock('../../src/lib/data/offline-talks.json', () => ({ default: [legacyBundle, legacyCoverBundle, recordedBundle] }));
vi.mock('../../src/lib/browser/offline-content-packages', () => ({ savedContentItems: mocks.saved, saveContentPackage: mocks.save }));
vi.mock('../../src/lib/browser/session-cover', () => ({ saveCoverOffline: mocks.image, offlineImageRemoteSource: (source: string) => source }));
vi.mock('../../src/lib/browser/offline-books-sync', () => ({ rememberCompletedBook: mocks.book }));
vi.mock('../../src/lib/browser/remote-scriptures', () => ({
  loadRemoteScriptureCatalog: vi.fn(async () => []), getRemoteScriptureBook: () => null,
  isRemoteScriptureVersionSaved: vi.fn(async () => false), downloadRemoteScripture: vi.fn(), remoteScriptureImageUrl: (key: string) => key,
}));
import { checkContentUpdates, downloadContentUpdates, ContentUpdateUnavailableError } from '../../src/lib/browser/content-update-client';

const item = (id: string, group: ContentUpdateItem['group'] = 'book'): ContentUpdateItem => ({
  kind: group === 'talk' ? 'talk' : 'article', group, mode: group === 'pdf' || group === 'talk' ? 'shell' : 'full',
  version: 'a'.repeat(64), row: { id, tieu_de: id, has_muc_luc: group === 'book' ? 1 : 0 },
});
const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
beforeEach(() => { vi.clearAllMocks(); mocks.saved.mockResolvedValue([]); mocks.save.mockResolvedValue(undefined); });

describe('cover size estimates', () => {
  afterEach(() => { vi.useRealTimers(); });

  const withCover = (id: string, source: string) => ({ ...item(id, 'pdf'), row: { id, anh_url: source } });

  it('estimates seven unique delayed covers in three bounded waves without downloading content', async () => {
    vi.useFakeTimers();
    const items = Array.from({ length: 7 }, (_, index) => withCover(`cover-${index}`, `https://images.test/${index}.webp`));
    items.push(withCover('duplicate-cover', String(items[0].row.anh_url)));
    const started: number[] = [];
    const cancelled = vi.fn();
    let active = 0, maximumActive = 0;
    let firstHead!: () => void;
    const headStarted = new Promise<void>(resolve => { firstHead = resolve; });
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== 'HEAD') return json({ items, articlesNext: null, talksNext: null });
      started.push(Date.now());
      active++;
      maximumActive = Math.max(maximumActive, active);
      firstHead();
      await new Promise<void>(resolve => setTimeout(resolve, 100));
      active--;
      return new Response(new ReadableStream({ cancel: cancelled }), {
        headers: { 'content-length': '200', 'content-type': 'image/webp' },
      });
    });
    const check = checkContentUpdates(new AbortController().signal, fetcher);
    await headStarted;
    await vi.runAllTimersAsync();
    const result = await check;
    const elapsed = Date.now() - started[0];
    expect({ maximumActive, elapsed }).toEqual({ maximumActive: 3, elapsed: 300 });
    expect(started.map(time => time - started[0])).toEqual([0, 0, 0, 100, 100, 100, 200]);
    expect(result).toMatchObject({ items, sizes: [], unknownImages: 0,
      bytes: new TextEncoder().encode(JSON.stringify(items)).byteLength + 7 * 200 });
    expect(fetcher).toHaveBeenCalledTimes(8);
    expect(fetcher.mock.calls.slice(1).every(([, init]) => init?.method === 'HEAD' && init.credentials === 'omit')).toBe(true);
    expect(new Set(fetcher.mock.calls.slice(1).map(([url]) => String(url))).size).toBe(7);
    expect(cancelled).toHaveBeenCalledTimes(7);
    expect(vi.getTimerCount()).toBe(0);
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.image).not.toHaveBeenCalled();
    expect(mocks.book).not.toHaveBeenCalled();
  });

  it('keeps unknown-image accounting and validates image lengths while cancelling every response body', async () => {
    const book = { ...item('illustrated-book'), row: { id: 'illustrated-book', anh_url: 'https://images.test/0.webp' } };
    const items = [book, ...Array.from({ length: 9 }, (_, index) => withCover(`invalid-${index}`, `https://images.test/${index + 1}.webp`))];
    const sizes = [{ id: book.row.id, bytes: 400, chapters: 1, illustrated: true }];
    const cancelled = vi.fn();
    const responses = [
      { length: '200', type: 'image/webp' }, { length: null, type: 'image/webp' },
      { length: '0', type: 'image/webp' }, { length: '-1', type: 'image/webp' },
      { length: '1.5', type: 'image/webp' }, { length: String(Number.MAX_SAFE_INTEGER + 1), type: 'image/webp' },
      { length: 'invalid', type: 'image/webp' }, { length: '300', type: 'text/html' },
      { length: '300', type: 'image/webp', status: 404 }, null,
    ];
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== 'HEAD') return json(String(input).includes('action=estimate') ? sizes : { items, articlesNext: null, talksNext: null });
      const response = responses[Number(new URL(String(input)).pathname.split('/').pop()!.split('.')[0])];
      if (!response) throw new Error('offline');
      const headers = new Headers({ 'content-type': response.type });
      if (response.length !== null) headers.set('content-length', response.length);
      return new Response(new ReadableStream({ cancel: cancelled }), { headers, status: response.status ?? 200 });
    });
    const result = await checkContentUpdates(new AbortController().signal, fetcher);
    expect(result).toMatchObject({ items, sizes, unknownImages: 10,
      bytes: new TextEncoder().encode(JSON.stringify(items)).byteLength + 400 + 200 });
    expect(fetcher).toHaveBeenCalledTimes(12);
    expect(cancelled).toHaveBeenCalledTimes(9);
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.image).not.toHaveBeenCalled();
  });

  it('aborts all active legacy-signal estimates, stops the queue and releases deadline timers and listeners', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    Object.defineProperty(controller.signal, 'throwIfAborted', { value: undefined });
    Object.defineProperty(controller.signal, 'reason', { value: undefined });
    const added = vi.spyOn(controller.signal, 'addEventListener');
    const removed = vi.spyOn(controller.signal, 'removeEventListener');
    const items = Array.from({ length: 7 }, (_, index) => withCover(`abort-${index}`, `https://images.test/${index}.webp`));
    let active = 0;
    let firstHead!: () => void;
    const headStarted = new Promise<void>(resolve => { firstHead = resolve; });
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== 'HEAD') return json({ items, articlesNext: null, talksNext: null });
      active++;
      firstHead();
      return new Promise<Response>((_resolve, reject) => {
        const signal = init.signal!;
        const abort = () => { active--; signal.removeEventListener('abort', abort); reject(new DOMException('Aborted', 'AbortError')); };
        signal.addEventListener('abort', abort, { once: true });
      });
    });
    const check = checkContentUpdates(controller.signal, fetcher);
    const rejected = expect(check).rejects.toMatchObject({ name: 'AbortError' });
    await headStarted;
    controller.abort();
    await rejected;
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(active).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(removed.mock.calls.filter(([type]) => type === 'abort')).toHaveLength(added.mock.calls.filter(([type]) => type === 'abort').length);
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.image).not.toHaveBeenCalled();
    added.mockRestore();
    removed.mockRestore();
  });
});

describe('manual update confirmation and download boundaries', () => {
  it('checks the catalog when requested and leaves downloads pending confirmation', async () => {
    const pdf = item('fresh-pdf', 'pdf');
    const fetcher = vi.fn(async () => json({ items: [pdf], articlesNext: null, talksNext: null }));
    const plan = await checkContentUpdates(new AbortController().signal, fetcher);
    expect(plan.items).toEqual([pdf]);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it('checks and saves update shells with an iOS 15 signal lacking throwIfAborted', async () => {
    const signal = new AbortController().signal;
    Object.defineProperty(signal, 'throwIfAborted', { value: undefined });
    const talk = item('ios15-talk', 'talk');
    const fetcher = vi.fn(async () => json({ items: [talk], articlesNext: null, talksNext: null }));
    const plan = await checkContentUpdates(signal, fetcher);
    expect(plan.items).toEqual([talk]);
    expect(fetcher).toHaveBeenCalledOnce();
    await expect(downloadContentUpdates(plan, signal, vi.fn(), fetcher)).resolves.toEqual({ completed: 1, failed: [] });
    expect(mocks.save).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('rejects an already cancelled legacy signal before fetching or saving', async () => {
    const controller = new AbortController();
    Object.defineProperty(controller.signal, 'throwIfAborted', { value: undefined });
    Object.defineProperty(controller.signal, 'reason', { value: undefined });
    controller.abort();
    const fetcher = vi.fn();
    await expect(checkContentUpdates(controller.signal, fetcher)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('does not offer an album update when the same web metadata is already bundled', async () => {
    const row = legacyBundle;
    const album = { ...item(row.id, 'talk'), row, version: await contentVersion(row, 'talk') };
    const fetcher = vi.fn(async () => json({ items: [album], articlesNext: null, talksNext: null }));
    expect((await checkContentUpdates(new AbortController().signal, fetcher)).items).toEqual([]);
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it('uses the recorded server version of a new bundle and notices when it changes', async () => {
    const album = item(recordedBundle.id, 'talk');
    album.version = recordedBundle.bundled_content_version;
    const fetcher = vi.fn(async () => json({ items: [album], articlesNext: null, talksNext: null }));
    expect((await checkContentUpdates(new AbortController().signal, fetcher)).items).toEqual([]);
    expect(fetcher).toHaveBeenCalledOnce();
    album.version = 'd'.repeat(64);
    expect((await checkContentUpdates(new AbortController().signal, fetcher)).items).toEqual([album]);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it('recognizes a bundled cover replacement but offers a later editorial album change', async () => {
    const bundled = legacyCoverBundle;
    const row = {
      ...bundled,
      anh_dai_dien: 'https://i0.wp.com/tinhtan.org/wp-content/uploads/2019/08/HT.-Th%C3%ADch-H%E1%BA%A3i-Quang.jpg?ssl=1#pos=53%25%2014%25',
    };
    const album = { ...item(row.id, 'talk'), row, version: await contentVersion(row, 'talk') };
    const fetcher = vi.fn(async () => json({ items: [album], articlesNext: null, talksNext: null }));
    expect((await checkContentUpdates(new AbortController().signal, fetcher)).items).toEqual([]);
    expect(fetcher).toHaveBeenCalledOnce();

    album.row = { ...row, tieu_de: 'Tên album mới' };
    album.version = await contentVersion(album.row, 'talk');
    expect((await checkContentUpdates(new AbortController().signal, fetcher)).items).toEqual([album]);
  });

  it('does not offer a book already bundled when a previous version remains downloaded', async () => {
    const bundled = bundledArticles.find(row => row.id === 'tt_1781274943336')!;
    const ritual = { ...item(bundled.id, 'ritual'), row: { ...bundled, anh_url: '' } };
    mocks.saved.mockResolvedValue([{
      ...ritual, version: 'b'.repeat(64),
      row: { ...ritual.row, updated_at: new Date(Date.parse(bundled.updated_at) - 1000).toISOString() },
    }]);
    const fetcher = vi.fn(async (input: RequestInfo | URL) => json(String(input).includes('action=estimate')
      ? [{ id: bundled.id, bytes: 100, chapters: 1, illustrated: false }]
      : { items: [ritual], articlesNext: null, talksNext: null }));
    expect((await checkContentUpdates(new AbortController().signal, fetcher)).items).toEqual([]);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('does not ask to download an unchanged ritual already bundled with the app', async () => {
    const bundled = bundledArticles.find(row => row.id === 'tt_1781274943336')!;
    const ritual = { ...item(bundled.id, 'ritual'), row: { ...bundled, anh_url: '' } };
    const fetcher = vi.fn(async () => json({ items: [ritual], articlesNext: null, talksNext: null }));
    const result = await checkContentUpdates(new AbortController().signal, fetcher);
    expect(result.items).toEqual([]);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('offers a newer web revision of a bundled ritual but never downloads it before consent', async () => {
    const bundled = bundledArticles.find(row => row.id === 'tt_1781274943336')!;
    const ritual = { ...item(bundled.id, 'ritual'), row: { ...bundled, anh_url: '', updated_at: '2099-01-01T00:00:00Z' } };
    const fetcher = vi.fn(async (input: RequestInfo | URL) => json(String(input).includes('action=estimate')
      ? [{ id: bundled.id, bytes: 100, chapters: 1, illustrated: false }]
      : { items: [ritual], articlesNext: null, talksNext: null }));
    const result = await checkContentUpdates(new AbortController().signal, fetcher);
    expect(result.items).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.every(([url]) => !String(url).includes('action=article'))).toBe(true);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('checks all metadata and sizes, but never downloads full packages before confirmation', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'https://test');
      return json(url.searchParams.get('action') === 'estimate'
        ? [{ id: 'fresh-book', bytes: 2000000, chapters: 4, illustrated: false }]
        : { items: [item('fresh-book'), item('fresh-pdf', 'pdf'), item('fresh-talk', 'talk')], articlesNext: null, talksNext: null });
    });
    const result = await checkContentUpdates(new AbortController().signal, fetcher as typeof fetch);
    expect(result.items).toHaveLength(3);
    expect(result.bytes).toBeGreaterThan(2000000);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.every(([url]) => !String(url).includes('action=article'))).toBe(true);
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.image).not.toHaveBeenCalled();
  });

  it('does not re-download versions already fully saved on the device', async () => {
    mocks.saved.mockResolvedValue([item('saved')]);
    const fetcher = vi.fn(async () => json({ items: [item('saved')], articlesNext: null, talksNext: null }));
    expect((await checkContentUpdates(new AbortController().signal, fetcher as typeof fetch)).items).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('finishes both catalogs across pages without re-reading a finished catalog', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json({ items: [], articlesNext: 'cursor-a', talksNext: null }))
      .mockResolvedValueOnce(json({ items: [item('fresh-pdf', 'pdf')], articlesNext: null, talksNext: null }));
    const result = await checkContentUpdates(new AbortController().signal, fetcher);
    expect(result.items).toHaveLength(1);
    expect(String(fetcher.mock.calls[1][0])).toContain('talksDone=1');
    expect(String(fetcher.mock.calls[1][0])).toContain('articlesAfter=cursor-a');
  });

  it('downloads PDF and talk shells without fetching PDF or audio binaries', async () => {
    const pdf = item('pdf', 'pdf'); pdf.row.pdf_url = 'https://test/large.pdf';
    const talk = item('talk', 'talk'); talk.row.tracks = [{ title: 'Audio', url: 'https://test/large.mp3' }];
    const fetcher = vi.fn();
    const result = await downloadContentUpdates({ items: [pdf, talk], sizes: [], bytes: 400, unknownImages: 0 }, new AbortController().signal, vi.fn(), fetcher);
    expect(result).toEqual({ completed: 2, failed: [] });
    expect(fetcher).not.toHaveBeenCalled();
    expect(mocks.save).toHaveBeenCalledTimes(2);
    expect(mocks.book).not.toHaveBeenCalled();
  });

  it('assembles every chapter page before publishing a complete book', async () => {
    const book = item('book');
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json({ article: { ...book.row, noi_dung: '' }, chapters: [{ id: 'c0', so_thu_tu: 0, noi_dung: 'A' }], next: 0 }))
      .mockResolvedValueOnce(json({ article: { ...book.row, noi_dung: '' }, chapters: [{ id: 'c1', so_thu_tu: 1, noi_dung: 'B' }], next: null }));
    const result = await downloadContentUpdates({ items: [book], sizes: [{ id: 'book', bytes: 2, chapters: 2, illustrated: false }], bytes: 200, unknownImages: 0 }, new AbortController().signal, vi.fn(), fetcher);
    expect(result).toEqual({ completed: 1, failed: [] });
    expect(mocks.save.mock.calls[0][2]).toHaveLength(2);
    expect(mocks.book).toHaveBeenCalledOnce();
    expect(String(fetcher.mock.calls[1][0])).toContain('after=0');
  });

  it('keeps the old package if any chapter is missing or fails', async () => {
    const book = item('book');
    const fetcher = vi.fn(async () => json({ article: book.row, chapters: [{ id: 'c0', noi_dung: '' }], next: null }));
    const result = await downloadContentUpdates({ items: [book], sizes: [{ id: 'book', bytes: 500, chapters: 2, illustrated: false }], bytes: 500, unknownImages: 0 }, new AbortController().signal, vi.fn(), fetcher);
    expect(result).toEqual({ completed: 0, failed: ['book'] });
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.book).not.toHaveBeenCalled();
  });

  it('rejects old-server HTML and aborted checks instead of claiming the catalog is current', async () => {
    const missingApi = vi.fn(async () => new Response(JSON.stringify({ error: { code: 'not_found' } }), { status: 404, headers: { 'content-type': 'application/json' } }));
    await expect(checkContentUpdates(new AbortController().signal, missingApi)).rejects.toBeInstanceOf(ContentUpdateUnavailableError);
    expect(missingApi).toHaveBeenCalledOnce();
    await expect(checkContentUpdates(new AbortController().signal, vi.fn(async () => new Response('<html>', { headers: { 'content-type': 'text/html' } })))) .rejects.toThrow();
    const controller = new AbortController(); controller.abort();
    const fetcher = vi.fn();
    await expect(checkContentUpdates(controller.signal, fetcher)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
