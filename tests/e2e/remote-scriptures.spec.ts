import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { RemoteScriptureBook, RemoteScriptureCatalog, RemoteScripturePack } from '../../src/lib/contracts/remote-scriptures';
import { deferStartupNotification, settleClient } from './runtime-helpers';

const sha = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');
const publicationRoot = path.resolve('.artifacts/nikaya-import-20261203/r2-publication');
const actualCatalogFile = path.join(publicationRoot, 'scriptures/catalog-v1.json');
const proofRoot = path.resolve('.artifacts/nikaya-import-20261203/qa');
const legacyId = 'legacy-r2-qa-scripture';
const legacy = { id: legacyId, tieu_de: 'LEGACY TEST SUTRA', tac_gia: 'QA fixture', danh_muc: 'KINH PHẬT',
  tom_tat: '', noi_dung: '<p>Existing reader fixture.</p>', tags: '', anh_url: '', has_muc_luc: 1,
  so_tap: 1, tap_tieu_de: ['LEGACY CHAPTER'], trang_thai: 'Hoàn thành', ngay_dang: '2026-01-01',
  created_at: '2026-01-01', updated_at: '2026-01-01' };
const legacyChapters = [{ id: 'legacy:0', bai_viet_id: legacyId, so_thu_tu: 0, tieu_de: 'LEGACY CHAPTER',
  tom_tat: '', noi_dung: '<p>Existing legacy scripture remains readable before and after a remote download.</p>' }];

interface Fixture { catalog: RemoteScriptureCatalog; files: Map<string, Buffer>; }

/** A tiny valid pack keeps the download contract test runnable without private/ignored publication files. */
function hermeticFixture(): Fixture {
  const files = new Map<string, Buffer>();
  const cover = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');
  const coverKey = `scriptures/covers/${sha(cover)}.webp`;
  files.set(coverKey, cover);
  const id = 'remote-r2-qa-scripture';
  const edition = (locale: 'vi' | 'en', count: number) => {
    const title = locale === 'vi' ? 'KINH KIỂM TRA TẢI NGOẠI TUYẾN' : 'OFFLINE SCRIPTURE QA';
    const chapters = Array.from({ length: count }, (_, index) => ({ id: `${id}:${locale}:${index}`, bai_viet_id: id,
      so_thu_tu: index, tieu_de: `${locale === 'vi' ? 'QUYỂN' : 'SECTION'} ${index + 1}`, tom_tat: '',
      noi_dung: locale === 'vi' ? `<p>Nội dung kiểm tra độc lập, quyển ${index + 1}.</p>` : `<p>Independent English fixture text, section ${index + 1}.</p>` }));
    return { article: { ...legacy, id, tieu_de: title, tac_gia: locale === 'en' ? 'English QA fixture' : 'Bản kiểm tra',
      noi_dung: `<h2>${title}</h2>`, so_tap: count, tap_tieu_de: chapters.map(row => row.tieu_de),
      anh_url: `https://media.quangtu.vn/${coverKey}`, link_ngoai: '', noi_bat: 0, pdf_url: '' }, chapters };
  };
  const pack: RemoteScripturePack = { schemaVersion: 1, id, editions: { vi: edition('vi', 2), en: edition('en', 3) },
    assets: [{ key: coverKey, contentType: 'image/webp', sha256: sha(cover), base64: cover.toString('base64') }] };
  const bytes = Buffer.from(JSON.stringify(pack));
  const digest = sha(bytes);
  const key = `scriptures/packs/${digest}.json`;
  files.set(key, bytes);
  const metadata = (locale: 'vi' | 'en') => ({ title: pack.editions[locale]!.article.tieu_de,
    author: pack.editions[locale]!.article.tac_gia, summary: '', chapterCount: pack.editions[locale]!.chapters.length, coverKey });
  const books: RemoteScriptureBook[] = [{ id, key, sha256: digest, bytes: bytes.length,
    publishedAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
    editions: { vi: metadata('vi'), en: metadata('en') } }];
  const catalog: RemoteScriptureCatalog = { schemaVersion: 1, revision: sha(JSON.stringify(books)), updatedAt: '2030-01-01', books };
  files.set('scriptures/catalog-v1.json', Buffer.from(JSON.stringify(catalog)));
  return { catalog, files };
}

function hermeticBulkFixture(): Fixture {
  const fixture = hermeticFixture();
  const original = fixture.catalog.books[0];
  const firstPack = JSON.parse(fixture.files.get(original.key)!.toString('utf8')) as RemoteScripturePack;
  const id = 'remote-r2-qa-vietnamese-only';
  const title = 'KINH KIỂM TRA BỘ THỨ HAI';
  const chapters = firstPack.editions.vi.chapters.map((chapter, index) => ({ ...chapter,
    id: `${id}:vi:${index}`, bai_viet_id: id }));
  const pack: RemoteScripturePack = { schemaVersion: 1, id, assets: firstPack.assets,
    editions: { vi: { article: { ...firstPack.editions.vi.article, id, tieu_de: title }, chapters } } };
  const bytes = Buffer.from(JSON.stringify(pack));
  const digest = sha(bytes), key = `scriptures/packs/${digest}.json`;
  fixture.files.set(key, bytes);
  fixture.catalog.books.push({ ...original, id, key, sha256: digest, bytes: bytes.length,
    editions: { vi: { ...original.editions.vi, title } } });
  fixture.catalog.revision = sha(JSON.stringify(fixture.catalog.books));
  fixture.files.set('scriptures/catalog-v1.json', Buffer.from(JSON.stringify(fixture.catalog)));
  return fixture;
}

function actualFixture(): Fixture {
  const catalog = JSON.parse(readFileSync(actualCatalogFile, 'utf8')) as RemoteScriptureCatalog;
  const files = new Map<string, Buffer>();
  files.set('scriptures/catalog-v1.json', readFileSync(actualCatalogFile));
  for (const book of catalog.books) {
    files.set(book.key, readFileSync(path.join(publicationRoot, book.key)));
    for (const edition of Object.values(book.editions)) files.set(edition.coverKey, readFileSync(path.join(publicationRoot, edition.coverKey)));
  }
  return { catalog, files };
}

async function install(page: Page, info: TestInfo, fixture: Fixture, locale: 'vi' | 'en', dark = false, native = false) {
  const base = String(info.project.use.baseURL || process.env.SVELTEKIT_BASE_URL || 'http://localhost:8787');
  const origin = new URL(base).origin;
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(new URL(origin).hostname);
  await deferStartupNotification(page);
  await page.addInitScript(({ language, isDark, nativeApp }) => {
    localStorage.setItem('tutam_locale', language);
    localStorage.setItem('tutam_dark_mode', isDark ? '1' : '0');
    localStorage.setItem('tutam_theme_mode', isDark ? 'dark' : 'light');
    if (nativeApp) {
      const runtime = window as unknown as { CapacitorCustomPlatform: { name: string }; Capacitor: Record<string, unknown> };
      runtime.CapacitorCustomPlatform = { name: 'android' };
      runtime.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {} };
      localStorage.removeItem('tutam_book_update_checked_at_v1');
    }
  }, { language: locale, isDark: dark, nativeApp: native });
  const requests = { packs: [] as string[], images: [] as string[], catalogs: [] as string[], updates: [] as string[],
    dataApi: [] as string[], externalBlocked: [] as string[], mutationsStubbed: [] as string[] };
  const gates = new Map<string, { promise: Promise<void>; release: () => void }>();
  const corrupt = new Set<string>();
  let disconnected = false;
  const hold = (book: RemoteScriptureBook) => {
    let release!: () => void;
    const promise = new Promise<void>(resolve => { release = resolve; });
    gates.set(book.key, { promise, release });
    return () => { gates.delete(book.key); release(); };
  };
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    const apiHeaders = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true',
      'access-control-allow-methods': 'GET,HEAD,POST,PATCH,PUT,DELETE,OPTIONS',
      'access-control-allow-headers': request.headers()['access-control-request-headers'] || 'content-type,x-csrf-token' };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: apiHeaders }); return;
    }
    const media = /\/api\/public-media\/(scriptures\/.*)$/u.exec(url.pathname);
    if (media) {
      const key = decodeURIComponent(media[1]);
      if (key.startsWith('scriptures/packs/')) requests.packs.push(key);
      if (key.startsWith('scriptures/images/')) requests.images.push(key);
      if (key === 'scriptures/catalog-v1.json') requests.catalogs.push(key);
      if (disconnected) { await route.abort('internetdisconnected'); return; }
      const gate = gates.get(key);
      if (gate) await gate.promise;
      const body = corrupt.has(key) ? Buffer.from('{"corrupt":true}') : fixture.files.get(key);
      try {
        if (!body) await route.fulfill({ status: 404, body: 'Missing local R2 fixture' });
        else await route.fulfill({ status: 200, body, headers: {
          'content-type': key.endsWith('.webp') ? 'image/webp' : 'application/json; charset=utf-8',
          'content-length': String(body.length), 'access-control-allow-origin': '*',
          'cache-control': 'public, max-age=31536000, immutable',
        } });
      } catch { /* A deliberately cancelled request can finish after its browser owner is gone. */ }
      return;
    }
    if (/^https?:$/u.test(url.protocol) && url.origin !== origin && !(native && url.pathname.startsWith('/api/'))) {
      requests.externalBlocked.push(`${request.method()} ${url.origin}${url.pathname}`);
      await route.abort('blockedbyclient'); return;
    }
    if (url.pathname.startsWith('/api/')) {
      if (url.pathname.startsWith('/api/data/') || url.pathname.startsWith('/api/articles/')) requests.dataApi.push(url.pathname + url.search);
      if (!['GET', 'HEAD'].includes(request.method())) {
        requests.mutationsStubbed.push(`${request.method()} ${url.pathname}`);
        await route.fulfill({ json: { success: true }, headers: apiHeaders }); return;
      }
      if (url.pathname === '/api/auth/session' || url.pathname === '/api/session') {
        await route.fulfill({ json: { authenticated: false, user: null, csrfToken: null, expiresAt: null }, headers: apiHeaders }); return;
      }
      if (url.pathname === '/api/articles' || url.pathname === '/api/data/baiviet') {
        await route.fulfill({ json: [legacy], headers: apiHeaders }); return;
      }
      if (url.pathname === '/api/data/tap_noi_dung' || url.pathname === `/api/articles/${legacyId}/chapters`) {
        await route.fulfill({ json: legacyChapters, headers: apiHeaders }); return;
      }
      if (url.pathname === '/api/content-updates') {
        requests.updates.push(url.pathname + url.search);
        await route.fulfill({ json: { items: [], articlesNext: null, talksNext: null, chapterIndexVersion: 1 }, headers: apiHeaders }); return;
      }
      await route.fulfill({ json: [], headers: apiHeaders }); return;
    }
    await route.continue();
  });
  return { requests, corrupt, hold, offline: async () => {
    disconnected = true;
    // Native-style offline reload: the local application shell/assets remain available, all R2 I/O is blocked.
    await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
  } };
}

async function openBook(page: Page, id: string) {
  await page.goto(`/tu-tap?article=${encodeURIComponent(id)}`);
  await settleClient(page);
}

async function geometry(page: Page, dialog = page.locator('.scripture-download__panel')) {
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  const viewport = page.viewportSize()!;
  expect(Math.abs(box!.x + box!.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(3);
  expect(Math.abs(box!.y + box!.height / 2 - viewport.height / 2)).toBeLessThanOrEqual(3);
  expect(box!.width).toBeLessThanOrEqual(401);
  for (const button of await dialog.locator('button:visible').all()) {
    const rect = await button.boundingBox();
    expect(rect!.height).toBeGreaterThanOrEqual(44);
    expect(rect!.width).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}

async function proof(page: Page, info: TestInfo, name: string, value: unknown) {
  mkdirSync(proofRoot, { recursive: true });
  const stem = `${info.project.name}-${name}`;
  await page.screenshot({ path: path.join(proofRoot, `${stem}.png`), animations: 'disabled' });
  writeFileSync(path.join(proofRoot, `${stem}.json`), JSON.stringify(value, null, 2));
}

async function homepageBulkUpdate(page: Page, info: TestInfo, fixture: Fixture, name: string) {
  const io = await install(page, info, fixture, 'en', false, true);
  const heldBook = fixture.catalog.books.find(book => !book.editions.en) ?? fixture.catalog.books[0];
  const release = io.hold(heldBook);
  await page.goto('/'); await settleClient(page);
  const update = page.locator('#content-updates > button');
  const dialog = page.locator('dialog[aria-labelledby="content-update-dialog-title"]');
  // The native fourteen-day books-only check is exercised, but must neither inspect R2 nor download packs.
  await expect.poll(() => io.requests.updates.some(url => new URL(url, 'http://fixture.invalid').searchParams.get('talksDone') === '1')).toBe(true);
  await expect(update).toHaveAttribute('aria-disabled', 'false');
  await expect(dialog).toHaveCount(0);
  expect(io.requests.catalogs).toHaveLength(0);
  expect(io.requests.packs).toHaveLength(0);
  await update.click();
  await expect(dialog.getByRole('heading')).toHaveText('Content ready to update');
  await expect(dialog.locator('li').filter({ hasText: 'Sutras · full content' }).locator('strong')).toHaveText(String(fixture.catalog.books.length));
  await expect(dialog.locator('li.book-name')).toHaveCount(0);
  await expect(dialog).not.toContainText(/KINH |Nội dung|Đang kiểm tra|Tải nội dung/u);
  const totalBytes = fixture.catalog.books.reduce((sum, book) => sum + book.bytes, 0);
  const displayedSize = (await dialog.locator('.size strong').innerText()).replace(/[≈\s]|MB/gu, '').replaceAll(',', '');
  expect(Math.abs(Number(displayedSize) * 1_000_000 - totalBytes)).toBeLessThanOrEqual(1000);
  expect(io.requests.packs).toHaveLength(0);
  await proof(page, info, `homepage-${name}-plan`, { bookCount: fixture.catalog.books.length, expectedPackBytes: totalBytes,
    displayedSizeMB: displayedSize, automaticR2Prefetch: false, ...io.requests });
  await dialog.getByRole('button', { name: 'Download content', exact: true }).click();
  await expect.poll(() => io.requests.packs.includes(heldBook.key)).toBe(true);
  await expect(dialog.getByRole('heading')).toHaveText('Downloading content…');
  // Vietnamese-only books use a generic English progress title; their Vietnamese title must not leak here.
  await expect(dialog).not.toContainText(/KINH |Kinh |Hủy tải|Đang tải|Nội dung/u);
  if (!heldBook.editions.en) await expect(dialog).toContainText('Sutras · full content');
  release();
  await expect(dialog.locator('div[aria-live="polite"]')).toContainText(`Updated: ${fixture.catalog.books.length}`);
  await expect(dialog.locator('.error')).toHaveCount(0);
  expect(io.requests.packs.slice().sort()).toEqual(fixture.catalog.books.map(book => book.key).sort());
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  const downloadedCount = io.requests.packs.length;
  await update.click();
  await expect(dialog).toContainText('No new content needs downloading.');
  await expect(dialog.getByRole('button', { name: 'Download content', exact: true })).toHaveCount(0);
  expect(io.requests.packs).toHaveLength(downloadedCount);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  const readable = fixture.catalog.books.find(book => book.id === 'kinh-dai-thua-trang-nghiem-bao-vuong')
    ?? fixture.catalog.books.find(book => book.editions.en)!;
  await openBook(page, readable.id);
  await expect(page.locator('.scripture-download')).toHaveCount(0);
  await expect(page.locator('.tt-preview__toc-list > button')).toHaveCount(readable.editions.en!.chapterCount);
  expect(io.requests.packs).toHaveLength(downloadedCount);
  await proof(page, info, `homepage-${name}-complete`, { bookCount: fixture.catalog.books.length, expectedPackBytes: totalBytes,
    reopenedBookId: readable.id, secondCheckPackGets: 0, ...io.requests });
}

for (const scenario of [
  { width: 375, dark: false, locale: 'vi' }, { width: 375, dark: true, locale: 'en' },
  { width: 1440, dark: false, locale: 'en' }, { width: 1440, dark: true, locale: 'vi' },
] as const) {
  test(`R2 explicit download ${scenario.width} ${scenario.dark ? 'dark' : 'light'} ${scenario.locale}`, async ({ page }, info) => {
    await page.setViewportSize({ width: scenario.width, height: scenario.width === 375 ? 812 : 1000 });
    const fixture = hermeticFixture(), book = fixture.catalog.books[0];
    const io = await install(page, info, fixture, scenario.locale, scenario.dark);
    const release = io.hold(book);
    await openBook(page, book.id);
    const modal = page.locator('.scripture-download');
    await expect(modal).toBeVisible();
    expect(io.requests.packs).toHaveLength(0);
    await geometry(page);
    await modal.locator('.scripture-download__primary').click();
    await expect.poll(() => io.requests.packs.length).toBe(1);
    await expect(modal.locator('.scripture-download__numbers strong')).toHaveText('0%');
    await expect(modal.locator('progress')).toHaveAttribute('value', '0');
    await expect(modal.locator('.scripture-download__numbers span')).toContainText('MB');
    await expect(modal.locator('.scripture-download__heading')).toHaveCount(0);
    await expect(modal.getByRole('heading')).toHaveCount(0);
    await expect(modal).not.toContainText(/Đang tải|Downloading[.…]/u);
    if (scenario.locale === 'en') await expect(modal).not.toContainText(/Hủy tải|Tiếng Việt|KINH KIỂM TRA/u);
    await geometry(page);
    await proof(page, info, `progress-${scenario.width}-${scenario.locale}-${scenario.dark}`, { ...io.requests, actualReceivedPercent: 0 });
    release();
    await expect(modal).toHaveCount(0);
    await expect(page.locator('.tt-preview__toc-list > button')).toHaveCount(scenario.locale === 'en' ? 3 : 2);
    await page.locator('.tt-preview__toc-list > button').first().click();
    await expect(page.locator('.reader-content').last()).toContainText(scenario.locale === 'en' ? 'Independent English fixture text' : 'Nội dung kiểm tra độc lập');
    expect(io.requests.packs).toEqual([book.key]);
    expect(io.requests.dataApi.some(url => url.includes(book.id))).toBe(false);
    await io.offline();
    await openBook(page, book.id);
    await expect(page.locator('.tt-preview__toc-list > button')).toHaveCount(scenario.locale === 'en' ? 3 : 2);
    await expect(page.locator('.scripture-download')).toHaveCount(0);
    expect(io.requests.packs).toEqual([book.key]);
  });
}

test('R2 cancellation, corrupt payload and retry retain explicit download control', async ({ page }, info) => {
  const fixture = hermeticFixture(), book = fixture.catalog.books[0];
  const io = await install(page, info, fixture, 'en');
  const release = io.hold(book);
  await openBook(page, book.id);
  await page.locator('.scripture-download__primary').click();
  await expect.poll(() => io.requests.packs.length).toBe(1);
  await page.getByRole('button', { name: 'Cancel download', exact: true }).click();
  release();
  await expect(page.locator('.scripture-download')).toHaveCount(0);
  expect(await page.evaluate(async id => Boolean(await (await caches.open('tutam-remote-scriptures-v1'))
    .match(`https://tutam-cache.local/scriptures/saved/${encodeURIComponent(id)}.json`)), book.id)).toBe(false);
  io.corrupt.add(book.key);
  await openBook(page, book.id);
  await expect(page.locator('.scripture-download')).toBeVisible();
  await page.locator('.scripture-download__primary').click();
  await expect(page.locator('.scripture-download__error')).toContainText('Download failed');
  await expect(page.locator('.scripture-download__primary')).toHaveText('Retry');
  expect(await page.evaluate(async id => Boolean(await (await caches.open('tutam-remote-scriptures-v1'))
    .match(`https://tutam-cache.local/scriptures/saved/${encodeURIComponent(id)}.json`)), book.id)).toBe(false);
  io.corrupt.delete(book.key);
  await page.locator('.scripture-download__primary').click();
  await expect(page.locator('.tt-preview__toc-list > button')).toHaveCount(3);
  expect(io.requests.packs).toEqual([book.key, book.key, book.key]);
});

test('the existing scripture reader remains readable before and after a remote book download', async ({ page }, info) => {
  const fixture = hermeticFixture(), book = fixture.catalog.books[0];
  const io = await install(page, info, fixture, 'vi');
  const checkLegacy = async () => {
    await openBook(page, legacyId);
    await expect(page.locator('.tt-preview__toc-list > button')).toHaveCount(1);
    await page.locator('.tt-preview__toc-list > button').first().click();
    await expect(page.locator('.reader-content').last()).toContainText('Existing legacy scripture remains readable');
  };
  await checkLegacy();
  await openBook(page, book.id);
  await page.locator('.scripture-download__primary').click();
  await expect(page.locator('.tt-preview__toc-list > button')).toHaveCount(2);
  await checkLegacy();
  expect(io.requests.packs).toEqual([book.key]);
});

test('homepage Update explicitly saves every R2 pack once and makes the next check empty @app-only', async ({ page }, info) => {
  test.skip(process.env.TUTAM_REMOTE_SCRIPTURE_TARGET === 'main', 'Homepage content updates belong to the mobile app checkout.');
  await homepageBulkUpdate(page, info, hermeticBulkFixture(), 'hermetic-two-books');
});

test.describe('actual staged scripture editions', () => {
  test.skip(!existsSync(actualCatalogFile), 'Actual source publication artifacts are not present; hermetic R2 contract cases above still run.');
  test('homepage Update saves all ten actual R2 scriptures without repackaging the app @app-only', async ({ page }, info) => {
    test.skip(process.env.TUTAM_REMOTE_SCRIPTURE_TARGET === 'main', 'Homepage content updates belong to the mobile app checkout.');
    test.setTimeout(60_000);
    const fixture = actualFixture();
    expect(fixture.catalog.books).toHaveLength(10);
    await homepageBulkUpdate(page, info, fixture, 'actual-ten-books');
  });
  for (const scenario of [
    { id: 'kinh-dai-thua-trang-nghiem-bao-vuong', locale: 'vi', chapters: 4 },
    { id: 'kinh-dai-thua-trang-nghiem-bao-vuong', locale: 'en', chapters: 4 },
    { id: 'kinh-42-chuong-vien-giac', locale: 'en', chapters: 42 },
    { id: 'kinh-bat-dai-nhan-giac-vien-giac', locale: 'en', chapters: 8 },
  ] as const) {
    test(`reads actual ${scenario.id} ${scenario.locale} with complete source boundaries`, async ({ page }, info) => {
      const fixture = actualFixture();
      const book = fixture.catalog.books.find(value => value.id === scenario.id)!;
      const pack = JSON.parse(fixture.files.get(book.key)!.toString('utf8')) as RemoteScripturePack;
      const edition = pack.editions[scenario.locale]!;
      const io = await install(page, info, fixture, scenario.locale);
      await openBook(page, book.id);
      await expect(page.locator('.scripture-download__book strong')).toHaveText(edition.article.tieu_de);
      await expect(page.locator('.scripture-download__book img')).toHaveAttribute('src', new RegExp(book.editions[scenario.locale]!.coverKey));
      expect(io.requests.packs).toHaveLength(0);
      await page.locator('.scripture-download__primary').click();
      const contents = page.locator('.tt-preview__toc-list > button');
      await expect(contents).toHaveCount(scenario.chapters);
      await expect(page.locator('.tt-preview__header h1')).toHaveText(edition.article.tieu_de);
      for (const index of [0, scenario.chapters - 1]) {
        if (index > 0) await openBook(page, book.id);
        await contents.nth(index).click();
        const reader = page.locator('.reader-content').last();
        await expect(reader).toBeVisible();
        const expected = await page.evaluate(html => new DOMParser().parseFromString(html, 'text/html').body.textContent!
          .replace(/\s+/gu, ' ').trim(), edition.chapters[index].noi_dung);
        const rendered = (await reader.textContent())!.replace(/\s+/gu, ' ').trim();
        expect(rendered).toContain(expected.slice(0, 100));
        expect(rendered).toContain(expected.slice(-100));
        if (scenario.locale === 'en') expect(rendered).not.toMatch(/Nội dung|Kinh văn tiếng Việt|Đang tải nội dung/u);
      }
      expect(io.requests.packs).toEqual([book.key]);
      await proof(page, info, `actual-${scenario.id}-${scenario.locale}`, { bookId: book.id, locale: scenario.locale,
        chapterCount: scenario.chapters, packSha: book.sha256, ...io.requests });
    });
  }

  test('English scripture catalog excludes all Vietnamese-only remote editions and labels', async ({ page }, info) => {
    const fixture = actualFixture();
    const io = await install(page, info, fixture, 'en');
    await page.goto('/tu-tap'); await settleClient(page);
    await page.locator('.tt-mode-card--kinh').click();
    const cards = page.locator('.tt-card');
    for (const book of fixture.catalog.books) {
      if (!book.editions.en) await expect(cards.filter({ hasText: book.editions.vi.title })).toHaveCount(0);
      else {
        const card = cards.filter({ hasText: book.editions.en.title });
        await expect(card).toHaveCount(1);
        await expect(card).not.toContainText(/KINH PHẬT|Vào tụng|Nhiều phẩm/u);
      }
    }
    expect(io.requests.packs).toHaveLength(0);
  });

  test('Chinese appendix images render from the downloaded eight-realizations pack without extra image I/O', async ({ page }, info) => {
    const fixture = actualFixture();
    const book = fixture.catalog.books.find(value => value.id === 'kinh-bat-dai-nhan-giac-vien-giac')!;
    const pack = JSON.parse(fixture.files.get(book.key)!.toString('utf8')) as RemoteScripturePack;
    const index = pack.editions.vi.chapters.findIndex(chapter => chapter.noi_dung.includes('remote-scripture-asset-'));
    expect(index).toBeGreaterThanOrEqual(0);
    const io = await install(page, info, fixture, 'vi');
    await openBook(page, book.id);
    await page.locator('.scripture-download__primary').click();
    await expect(page.locator('.tt-preview__toc-list > button')).toHaveCount(pack.editions.vi.chapters.length);
    await page.locator('.tt-preview__toc-list > button').nth(index).click();
    const images = page.locator('.reader-content img[class*="remote-scripture-asset-"]');
    await expect(images).toHaveCount(9);
    await expect.poll(() => images.evaluateAll(nodes => nodes.every(node => node instanceof HTMLImageElement
      && node.src.startsWith('blob:') && node.complete && node.naturalWidth > 0))).toBe(true);
    expect(io.requests.images).toEqual([]);
    expect(io.requests.packs).toEqual([book.key]);
    await proof(page, info, 'actual-eight-realizations-appendix', { appendixImages: 9, ...io.requests });
  });
});
