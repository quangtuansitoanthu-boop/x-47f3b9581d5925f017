import fs from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { remoteScriptureCopy, remoteScriptureError } from '../../../src/lib/i18n/remote-scriptures';

const script = fs.readFileSync('src/routes/tu-tap/+page.svelte', 'utf8').split('<script lang="ts">')[1].split('</script>')[0];
const ast = ts.createSourceFile('practice.ts', script, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const names = new Set(['openArticle', 'cacheRemoteScripture', 'beginRemoteScriptureDownload', 'closeRemoteScriptureDownload', 'mapArticleDetail', 'saveCurrentPracticePosition']);
const functions = ast.statements.filter(node => ts.isFunctionDeclaration(node) && node.name && names.has(node.name.text));
const code = ts.transpileModule(functions.map(node => node.getText(ast)).join('\n'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;

function harness(english = true) {
  const meta = (locale: string) => ({ title: locale === 'en' ? 'THE ROOT SUTRA' : 'KINH VIỆT',
    author: locale === 'en' ? 'English translator' : 'Dịch giả Việt', coverKey: `${locale}.webp` });
  const book = { id: 'new-r2-scripture', bytes: 500, editions: { vi: meta('vi'), ...(english ? { en: meta('en') } : {}) } };
  const edition = (locale: string, count: number) => ({ article: { id: book.id, tieu_de: meta(locale).title,
    noi_dung: locale === 'en' ? '<p>English introduction.</p>' : '<p>Lời giới thiệu.</p>',
    tac_gia: meta(locale).author, anh_url: '', danh_muc: 'KINH PHẬT', has_muc_luc: 1, tap_tieu_de: [] },
    chapters: Array.from({ length: count }, (_, index) => ({ bai_viet_id: book.id, so_thu_tu: index,
      tieu_de: `${locale === 'en' ? 'SECTION' : 'QUYỂN'} ${index + 1}`, tom_tat: '',
      noi_dung: locale === 'en' ? '<p>Original English text.</p>' : '<p>Kinh văn tiếng Việt.</p>' })) });
  const pack = { id: book.id, editions: { vi: edition('vi', 2), ...(english ? { en: edition('en', 3) } : {}) } };
  let saved: typeof pack | null = null;
  const state: Record<string, any> = {
    AbortController, Object, console,
    localeStore: { current: 'vi' }, articleRequestSequence: 0, chapterRequestSequence: 0,
    remoteScriptureController: null, pendingRemoteScripture: null, remoteScriptureProgress: null,
    remoteScriptureLoadError: '', articleLoadError: '', articleDetailCache: new Map(),
    currentArticle: null, currentChapterIndex: null, loadedChapters: {}, chapters: [],
    getRemoteScriptureBook: (id: string) => id === book.id ? book : null,
    readSavedRemoteScripture: vi.fn(async () => saved),
    downloadRemoteScripture: vi.fn(async (_book, options) => {
      options.onProgress({ receivedBytes: 185, totalBytes: 500, percent: 37 });
      saved = pack;
      return pack;
    }),
    remoteScriptureImageUrl: (key: string) => key ? `https://fixture.invalid/${key}` : '',
    remoteScriptureProgressId: (id: string, locale: string) => id === book.id ? `${id}:${locale}` : id,
    selectRemoteScriptureEdition: (value, locale) => value.editions[locale] ?? null,
    normalizePracticeCategory: () => 'KINH PHẬT', resolveMediaUrl: (url: string) => url,
    remoteScriptureCopy, remoteScriptureError,
    dismissCatalogOverlays: vi.fn(), loadBundledPracticeMantra: vi.fn(),
    fetchWithSessionRefresh: vi.fn(() => { throw new Error('R2 reader must not access D1'); }),
    resolveOfflineBundledResponse: vi.fn(() => { throw new Error('New R2 text must not be bundled'); }),
    readerProgress: { load: vi.fn(async () => null), save: vi.fn(), schedule: vi.fn(), flush: vi.fn(async () => 0) },
    currentDocumentScrollDepth: () => 50, currentChapterContent: null, showPracticeFeedback: vi.fn(),
  };
  runInNewContext(code, state);
  return { state, book, pack, save: () => { saved = pack; } };
}

describe('remote scripture entry into the existing practice reader', () => {
  it('asks before fetching a new pack, then hydrates all chapters without a D1 or bundled-text request', async () => {
    const h = harness();
    await h.state.openArticle({ id: h.book.id, title: 'KINH VIỆT' });
    expect(h.state.pendingRemoteScripture.book.id).toBe(h.book.id);
    expect(h.state.downloadRemoteScripture).not.toHaveBeenCalled();
    expect(h.state.fetchWithSessionRefresh).not.toHaveBeenCalled();
    await h.state.beginRemoteScriptureDownload();
    expect(h.state.downloadRemoteScripture).toHaveBeenCalledOnce();
    expect(h.state.screen).toBe('preview');
    expect(h.state.chapters).toHaveLength(2);
    expect(Object.keys(h.state.loadedChapters)).toHaveLength(2);
    expect(h.state.pendingRemoteScripture).toBeNull();
    expect(h.state.fetchWithSessionRefresh).not.toHaveBeenCalled();
    expect(h.state.resolveOfflineBundledResponse).not.toHaveBeenCalled();
    expect(h.state.loadBundledPracticeMantra).not.toHaveBeenCalled();
    await h.state.openArticle({ id: h.book.id });
    expect(h.state.downloadRemoteScripture).toHaveBeenCalledOnce();
  });

  it('opens the saved English edition with its own chapter count, body, title and cover', async () => {
    const h = harness(); h.save(); h.state.localeStore.current = 'en';
    await h.state.openArticle({ id: h.book.id, title: 'KINH VIỆT' });
    expect(h.state.currentArticle.title).toBe('THE ROOT SUTRA');
    expect(h.state.currentArticle.imageUrl).toContain('/en.webp');
    expect(h.state.currentArticle.content).toBe('<p>English introduction.</p>');
    expect(h.state.chapters.map((chapter: { title: string }) => chapter.title)).toEqual(['SECTION 1', 'SECTION 2', 'SECTION 3']);
    expect(Object.values(h.state.loadedChapters).map((row: any) => row.content)).toEqual(Array(3).fill('<p>Original English text.</p>'));
    expect(h.state.downloadRemoteScripture).not.toHaveBeenCalled();
  });

  it('does not silently substitute Vietnamese when the selected English edition is absent', async () => {
    const h = harness(false); h.state.localeStore.current = 'en';
    await h.state.openArticle({ id: h.book.id });
    expect(h.state.articleLoadError).toBe(remoteScriptureCopy('en').unavailable);
    expect(h.state.currentArticle).toBeNull();
    expect(h.state.readSavedRemoteScripture).not.toHaveBeenCalled();
    expect(h.state.downloadRemoteScripture).not.toHaveBeenCalled();
  });

  it('offers the newer pack when a saved older edition does not yet contain English', async () => {
    const h = harness(); h.state.localeStore.current = 'en';
    h.state.readSavedRemoteScripture = vi.fn(async () => ({ ...h.pack, editions: { vi: h.pack.editions.vi } }));
    await h.state.openArticle({ id: h.book.id });
    expect(h.state.pendingRemoteScripture.book.id).toBe(h.book.id);
    expect(h.state.currentArticle).toBeNull();
    expect(h.state.downloadRemoteScripture).not.toHaveBeenCalled();
  });

  it('uses the saved edition metadata while retaining an older verified pack', async () => {
    const h = harness(); h.save(); h.state.localeStore.current = 'en';
    h.book.editions.en!.title = 'NEW CATALOG EDITION';
    h.pack.editions.en!.article.tieu_de = 'SAVED ENGLISH EDITION';
    await h.state.openArticle({ id: h.book.id });
    expect(h.state.currentArticle.title).toBe('SAVED ENGLISH EDITION');
    expect(h.state.chapters).toHaveLength(3);
  });

  it('cancels the request and ignores a completion arriving after the dialog closes', async () => {
    const h = harness();
    let finish!: (pack: unknown) => void;
    h.state.downloadRemoteScripture = vi.fn(() => new Promise(resolve => { finish = resolve; }));
    await h.state.openArticle({ id: h.book.id });
    const pending = h.state.beginRemoteScriptureDownload();
    const controller = h.state.remoteScriptureController;
    h.state.closeRemoteScriptureDownload();
    expect(controller.signal.aborted).toBe(true);
    finish(h.pack); await pending;
    expect(h.state.currentArticle).toBeNull();
    expect(h.state.pendingRemoteScripture).toBeNull();
    expect(h.state.remoteScriptureProgress).toBeNull();
  });

  it('keeps a failed save retryable and reports its error in the chosen UI language', async () => {
    const h = harness(); h.state.localeStore.current = 'en';
    h.state.downloadRemoteScripture = vi.fn(async () => { throw new DOMException('Quota full', 'QuotaExceededError'); });
    await h.state.openArticle({ id: h.book.id });
    await h.state.beginRemoteScriptureDownload();
    expect(h.state.pendingRemoteScripture.book.id).toBe(h.book.id);
    expect(h.state.remoteScriptureProgress).toBeNull();
    expect(h.state.remoteScriptureLoadError).toBe(remoteScriptureCopy('en').storage);
    expect(h.state.remoteScriptureController).toBeNull();
    expect(h.state.currentArticle).toBeNull();
  });

  it('loads the English bookmark under its own progress ID instead of a Vietnamese ordinal', async () => {
    const h = harness(); h.save(); h.state.localeStore.current = 'en';
    await h.state.openArticle({ id: h.book.id }, false, false);
    expect(h.state.readerProgress.load).toHaveBeenCalledExactlyOnceWith(`${h.book.id}:en`);
    expect(h.state.currentChapterIndex).toBeNull();
    expect(h.state.chapters).toHaveLength(3);
  });

  it('saves the outgoing Vietnamese position under its own locale even after the UI switches to English', async () => {
    const h = harness(); h.save();
    await h.state.openArticle({ id: h.book.id });
    h.state.screen = 'practice'; h.state.practicePositionReady = true;
    h.state.currentChapterIndex = 1; h.state.currentChapterContent = h.state.loadedChapters[1];
    h.state.window = { scrollY: 100 }; h.state.localeStore.current = 'en';
    h.state.saveCurrentPracticePosition(false);
    expect(h.state.readerProgress.save).toHaveBeenCalledWith(expect.objectContaining({ articleId: `${h.book.id}:vi`, chapterIndex: 1 }));
    expect(h.state.readerProgress.flush).not.toHaveBeenCalled();
  });
});
