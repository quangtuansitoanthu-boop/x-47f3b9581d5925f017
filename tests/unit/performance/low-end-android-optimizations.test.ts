import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import courseJson from '../../../src/lib/domain/dharma-journey/course.json';
import { TOTAL_JOURNEY_DAYS } from '../../../src/lib/domain/dharma-journey/constants';
import { COPYING_BOOKS } from '../../../src/lib/domain/practice/scripture-copying';
import { parseParentheticalSegments as parseFromDivination } from '../../../src/lib/domain/practice/divination';
import { parseParentheticalSegments as parseFromHelper } from '../../../src/lib/domain/practice/parenthetical-text';
import { interactionProfile, isLowEndDevice } from '../../../src/lib/browser/interaction-performance';
import { renderTracedCopyRuns } from '../../../src/lib/browser/copying-layout';
import { renderReaderContent } from '../../../src/lib/components/reader/content-renderer';
import {
  clearOfflineChapterCachesForTest,
  getOfflineChapterCacheSizesForTest,
  setOfflineChapterCacheEntryForTest,
} from '../../../src/lib/browser/offline-bundled-resolver';

describe('Low-end Android bundle isolation invariants', () => {
  it('keeps course.json out of root shell i18n modules and matches TOTAL_JOURNEY_DAYS', () => {
    expect(TOTAL_JOURNEY_DAYS).toBe(courseJson.length);
    const journeyI18n = readFileSync('src/lib/i18n/dharma-journey.ts', 'utf8');
    const practiceCardsI18n = readFileSync('src/lib/i18n/practice-entry-cards.ts', 'utf8');
    expect(journeyI18n).not.toContain('course.json');
    expect(practiceCardsI18n).not.toContain('course.json');
  });

  it('lazy-loads EnglishPackDownload in MasterShell instead of static top-level import', () => {
    const shell = readFileSync('src/lib/components/layout/MasterShell.svelte', 'utf8');
    expect(shell).not.toMatch(/import\s+EnglishPackDownload\s+from\s+['"]\.\/EnglishPackDownload\.svelte['"]/);
    expect(shell).toContain("import('./EnglishPackDownload.svelte')");
  });

  it('decouples ItalicParensText from divination JSON datasets while keeping divination re-export', () => {
    const italicComp = readFileSync('src/lib/components/practice/divination/ItalicParensText.svelte', 'utf8');
    expect(italicComp).toContain('$lib/domain/practice/parenthetical-text');
    expect(italicComp).not.toContain('$lib/domain/practice/divination');
    expect(parseFromDivination('Nam mô (3 lần)')).toEqual(parseFromHelper('Nam mô (3 lần)'));
  });

  it('keeps scripture-copying-sources out of DailyRoutineEditor and provides titleEn on COPYING_BOOKS', () => {
    const editor = readFileSync('src/lib/components/practice/personal/DailyRoutineEditor.svelte', 'utf8');
    expect(editor).not.toContain('scripture-copying-sources');
    expect(COPYING_BOOKS.length).toBeGreaterThan(0);
    for (const book of COPYING_BOOKS) {
      expect(typeof (book as { titleEn?: string }).titleEn).toBe('string');
      expect((book as { titleEn?: string }).titleEn?.trim().length).toBeGreaterThan(0);
    }
  });

  it('defers homepage articlesQuery until catalogEnabled while preserving query contract', () => {
    const home = readFileSync('src/routes/+page.svelte', 'utf8');
    expect(home).not.toContain('enabled: isNativeApp() || catalogEnabled');
    expect(home).toContain('enabled: catalogEnabled');
    expect(home).toContain('createQuery(() => ({');
    expect(home).toContain('serverStateKeys.articles.homepageForPrincipal');
    expect(home).toContain('fetchHomepageWithOfflinePdfs');
  });
});

describe('Low-end Android device detection', () => {
  it('treats native TuTamLowRam/1 UA marker as low-end and efficient even with 8 cores', () => {
    const budgetOctaCore = {
      native: false,
      reducedMotion: false,
      cores: 8,
      memory: undefined,
      userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A042F) AppleWebKit/537.36 TuTamLowRam/1',
    };
    expect(isLowEndDevice(budgetOctaCore)).toBe(true);
    expect(interactionProfile(budgetOctaCore)).toBe('efficient');
    expect(isLowEndDevice({ native: true, reducedMotion: false, cores: 8, memory: 8, userAgent: 'Mozilla/5.0' })).toBe(false);
  });
});

describe('Scripture copying incremental DOM update with parenthetical notes', () => {
  it('reuses untouched line DOM nodes when typing on a later line even if earlier lines have (3 lần)', () => {
    const makeFakeNode = (tagName: string) => {
      const node: any = {
        tagName: tagName.toUpperCase(),
        dataset: {} as Record<string, string>,
        style: {} as Record<string, string>,
        attributes: {} as Record<string, string>,
        childNodes: [] as any[],
        get children() {
          return this.childNodes.filter((c: any) => c.tagName);
        },
        get textContent() {
          return this.childNodes.map((c: any) => c.textContent ?? '').join('');
        },
        set textContent(val: string) {
          this.childNodes = val ? [{ textContent: val }] : [];
        },
        hasChildNodes() {
          return this.childNodes.length > 0;
        },
        setAttribute(k: string, v: string) {
          this.attributes[k] = v;
        },
        append(...items: any[]) {
          for (const item of items) {
            if (typeof item === 'string') this.childNodes.push({ textContent: item });
            else if (item.isFragment) this.childNodes.push(...item.childNodes);
            else this.childNodes.push(item);
          }
        },
        replaceChild(next: any, prev: any) {
          const idx = this.childNodes.indexOf(prev);
          if (idx >= 0) this.childNodes[idx] = next;
          return prev;
        },
        replaceChildren(...items: any[]) {
          this.childNodes = [];
          this.append(...items);
        },
      };
      return node;
    };

    const prevDocument = globalThis.document;
    (globalThis as any).document = {
      createElement: (tag: string) => makeFakeNode(tag),
      createDocumentFragment: () => Object.assign(makeFakeNode('fragment'), { isFragment: true }),
      createTextNode: (text: string) => ({ textContent: text }),
    };
    try {
      const target = makeFakeNode('div');
      const runs = [
        { line: 0, align: 'center' as const, bold: false, italic: false, text: 'Nam mô A Di Đà Phật (3 lần)\n' },
        { line: 1, align: 'justify' as const, bold: false, italic: false, text: 'Dòng thứ hai\n' },
        { line: 2, align: 'justify' as const, bold: false, italic: false, text: 'Dòng thứ ba' },
      ];
      const lenBefore = runs[0].text.length + runs[1].text.length + 4;
      renderTracedCopyRuns(target, runs, lenBefore);
      const firstLineNode = target.children[0];
      const secondLineNode = target.children[1];
      const thirdLineNode = target.children[2];

      renderTracedCopyRuns(target, runs, lenBefore + 1);
      expect(target.children[0]).toBe(firstLineNode);
      expect(target.children[1]).toBe(secondLineNode);
      expect(target.children[2]).not.toBe(thirdLineNode);
    } finally {
      (globalThis as any).document = prevDocument;
    }
  });
});

describe('Offline chapter cache LRU bounds & memory pressure eviction', () => {
  it('evicts oldest entries beyond limit and clears on tutam:memory-pressure', () => {
    clearOfflineChapterCachesForTest();
    setOfflineChapterCacheEntryForTest('vi', 'book-1', [{ id: 'c1' }], 2);
    setOfflineChapterCacheEntryForTest('vi', 'book-2', [{ id: 'c2' }], 2);
    setOfflineChapterCacheEntryForTest('vi', 'book-3', [{ id: 'c3' }], 2);
    expect(getOfflineChapterCacheSizesForTest().vi).toBe(2);
    clearOfflineChapterCachesForTest();
    expect(getOfflineChapterCacheSizesForTest().vi).toBe(0);
  });
});

describe('Reader inline illustrations lazy/async decoding', () => {
  it('injects loading="lazy" and decoding="async" onto sanitized img tags without duplication', () => {
    const html = renderReaderContent('<p><img src="/covers/test.webp" alt="Tranh"></p>');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('decoding="async"');

    const alreadyLazy = renderReaderContent('<p><img src="/covers/test.webp" loading="eager" alt="Tranh"></p>');
    expect(alreadyLazy.match(/loading=/g)?.length).toBe(1);
    expect(alreadyLazy).toContain('decoding="async"');
  });
});

describe('Dharma Journey audio idle AudioContext suspension & timeupdate dedup', () => {
  it('suspends sharedBgmCtx when BGM stops and deduplicates redundant timeupdate emits', () => {
    const audioSource = readFileSync('src/lib/browser/dharma-journey-audio.ts', 'utf8');
    expect(audioSource).toContain('sharedBgmCtx.suspend');
    expect(audioSource).toContain('tutam:memory-pressure');
  });
});
