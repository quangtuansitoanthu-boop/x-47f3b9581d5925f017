import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  COPYING_BOOKS,
  compareCopy,
  maskParenthesizedNotes,
  type CopyBook,
} from '../../../src/lib/domain/practice/scripture-copying';
import {
  getCopyBook,
  getCopyBookEditions,
} from '../../../src/lib/domain/practice/scripture-copying-sources';
import { loadCopyBook } from '../../../src/lib/browser/scripture-copying-sources';
import { copySourceText } from '../../../src/lib/domain/practice/copying-formatting';
import {
  buildCopyReferenceSections,
  copyReferenceSectionSentences,
  projectCopyReferenceSection,
} from '../../../src/lib/domain/practice/copying-reference';
import {
  copyingChapterCompletion,
  copyingChapterReachedEnd,
  splitChapterCopyIntoBlocks,
} from '../../../src/lib/domain/practice/copying-completion-progress';
import { formatGhostRuns } from '../../../src/lib/domain/practice/copying-ghost-format';
import {
  createCopyBookRuns,
  type CopyBookRunStore,
} from '../../../src/lib/browser/scripture-copying-book-runs';
import { copyDraftKey } from '../../../src/lib/browser/scripture-copying-workspace';
import { recordCompletedBookCopy } from '../../../src/lib/browser/copying-completion';
import { getPracticeStorage } from '../../../src/lib/browser/practice-storage';
import { createCopyingService } from '../../../src/lib/server/services/scripture-copying';
import layoutsJson from '../../../src/lib/data/scripture-copying/layouts.json';

const VI_STRICT_RE =
  /[ĂăĐđƠơƯưẠạẢảẤấẦầẨẩẪẫẬậẮắẰằẲẳẴẵẶặẸẹẺẻẼẽẾếỀềỂểỄễỆệỈỉỊịỌọỎỏỐốỒồỔổỖỗỘộỚớỜờỞởỠỡỢợỤụỦủỨứỪừỬửỮữỰựỲỳỴỵỶỷỸỹ]/u;

function createMemoryBookRunStore(): CopyBookRunStore & { map: Map<string, unknown> } {
  const map = new Map<string, unknown>();
  return {
    map,
    async atomic(keys, change) {
      const snapshot = new Map<string, unknown>();
      for (const key of keys) {
        if (map.has(key)) snapshot.set(key, map.get(key));
      }
      const { writes, result } = change(snapshot);
      for (const [key, value] of writes.entries()) {
        if (value === undefined) map.delete(key);
        else map.set(key, value);
      }
      return result;
    },
  };
}

function createMemoryStorageLike() {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

function createFakeD1Env() {
  const rows = new Map<string, Record<string, unknown>>();
  return {
    DB: {
      prepare(sql: string) {
        return {
          bind(...params: unknown[]) {
            return {
              async first<T>() {
                if (sql.includes('INSERT INTO scripture_copy_chapters')) {
                  const [
                    userId, sutraId, chapter, runId, sourceVersion, textsJson,
                    completedBlocks, complete, mutationId, payloadHash, savedAt,
                  ] = params;
                  const row = {
                    user_id: userId,
                    sutra_id: sutraId,
                    chapter,
                    run_id: runId,
                    source_version: sourceVersion,
                    texts_json: textsJson,
                    completed_blocks: completedBlocks,
                    complete,
                    revision: 1,
                    mutation_id: mutationId,
                    payload_hash: payloadHash,
                    saved_at: savedAt,
                  };
                  rows.set(`${userId}:${sutraId}:${chapter}:${runId}`, row);
                  return row as unknown as T;
                }
                if (sql.includes('ORDER BY saved_at DESC')) {
                  return ([...rows.values()].at(-1) ?? null) as unknown as T;
                }
                return null;
              },
              async all() {
                return { results: [...rows.values()] };
              },
              async run() {
                return { success: true };
              },
            };
          },
        };
      },
    },
  } as unknown as Parameters<typeof createCopyingService>[0];
}

describe('Kinh Kim Cang Bát Nhã Ba La Mật in Chép kinh', () => {
  it('registers kim-cang in COPYING_BOOKS, domain registry, browser loader, and server cloud-save service', async () => {
    expect(COPYING_BOOKS.map(b => b.id)).toContain('kim-cang');
    expect(COPYING_BOOKS.find(b => b.id === 'kim-cang')).toMatchObject({
      id: 'kim-cang',
      title: 'KINH KIM CANG BÁT NHÃ BA LA MẬT',
      titleEn: 'DIAMOND PERFECTION OF WISDOM SUTRA',
      count: 1,
      unit: 'quyển',
    });

    const viBook = getCopyBook('kim-cang', undefined, 'vi');
    const enBook = getCopyBook('kim-cang', undefined, 'en');
    expect(viBook).toBeDefined();
    expect(enBook).toBeDefined();
    expect(viBook!.articleId).toBe('tt_1781359043077');
    expect(enBook!.articleId).toBe('tt_1781359043077');
    expect(viBook!.chapters).toHaveLength(1);
    expect(enBook!.chapters).toHaveLength(1);
    expect(getCopyBookEditions('kim-cang', 'vi')).toEqual([viBook]);
    expect(getCopyBookEditions('kim-cang', 'en')).toEqual([enBook]);
    expect(await loadCopyBook('kim-cang', undefined, 'vi')).toEqual(viBook);
    expect(await loadCopyBook('kim-cang', undefined, 'en')).toEqual(enBook);

    // Server D1 cloud-save accepts kim-cang without ValidationError
    const env = createFakeD1Env();
    const service = createCopyingService(env, 'user-kim-cang-1');
    const texts = viBook!.chapters[0].blocks.map((_, i) => (i === 0 ? viBook!.chapters[0].blocks[0] : ''));
    const saved = await service.save({
      sutraId: 'kim-cang',
      chapter: 1,
      runId: '11111111-1111-4111-8111-111111111111',
      mutationId: '22222222-2222-4222-8222-222222222222',
      sourceVersion: viBook!.version,
      revision: 0,
      texts,
    });
    expect(saved.completedBlocks).toBe(1);
    expect(saved.complete).toBe(false);
  });

  it('satisfies Buddhist scripture formatting, clean VI/EN text, projection, and 100% Normal + Ghost completion', () => {
    const viBook = getCopyBook('kim-cang', undefined, 'vi')!;
    const enBook = getCopyBook('kim-cang', undefined, 'en')!;

    // VI cleanliness & formatting
    const viBlocks = viBook.chapters[0].blocks;
    expect(viBlocks.length).toBeGreaterThan(20);
    for (const block of viBlocks) {
      expect(block).toBe(block.normalize('NFC'));
      expect(block).not.toMatch(/\p{L}-\p{L}/u);
      expect(block).not.toMatch(/\(\s*C\s*\)/u);
      expect(block).not.toMatch(/\{align:|[{}*]/u);
      expect(block.trim().split(/\s+/u).length).toBeLessThanOrEqual(155);
    }

    const viSections = buildCopyReferenceSections(viBook);
    expect(viSections).toHaveLength(1);
    const viProj = projectCopyReferenceSection(viBook, viSections[0]);
    const titleLine = viProj.lines[0];
    expect(titleLine.align).toBe('center');
    expect(titleLine.parts.map(p => p.text).join('').trim()).toBe('KINH KIM CANG BÁT NHÃ BA LA MẬT');
    expect(titleLine.parts.every(p => p.bold)).toBe(true);

    // Check centered heading, centered verse, justified prose, and italic parentheticals
    const huongTanHeading = viProj.lines.find(l => l.parts.map(p => p.text).join('').trim() === 'HƯƠNG TÁN');
    expect(huongTanHeading?.align).toBe('center');
    expect(huongTanHeading?.parts.every(p => p.bold)).toBe(true);

    const anThoDiaHeading = viProj.lines.find(l => l.parts.map(p => p.text).join('').trim() === 'ÁN THỔ ĐỊA CHÂN NGÔN');
    expect(anThoDiaHeading?.align).toBe('center');
    expect(anThoDiaHeading?.parts.every(p => p.bold)).toBe(true);

    const parenPart = viProj.lines
      .flatMap(l => l.parts)
      .find(p => p.text.includes('(3 lần)'));
    expect(parenPart).toBeDefined();
    expect(parenPart!.italic).toBe(true);

    expect(viProj.lines.some(l => l.align === 'justify')).toBe(true);

    // Normal & Ghost full-book typing for VI
    const viTyped = viBlocks.join(' ');
    const viSplit = splitChapterCopyIntoBlocks(viBlocks, viTyped, 0);
    expect(copyingChapterCompletion(viBlocks, viSplit).accepted).toBe(true);
    expect(copyingChapterReachedEnd(viBlocks, viSplit)).toBe(true);
    for (let i = 0; i < viBlocks.length; i++) {
      expect(compareCopy(viBlocks[i], viSplit[i], true).issues).toEqual([]);
    }
    const viGhost = formatGhostRuns(copyReferenceSectionSentences(viProj), viTyped);
    expect(viGhost.length).toBeGreaterThan(0);

    // EN cleanliness & formatting
    const rawEn = readFileSync('src/lib/data/scripture-copying/kim-cang-en.json', 'utf8');
    expect(VI_STRICT_RE.test(rawEn)).toBe(false);
    const enBlocks = enBook.chapters[0].blocks;
    for (const block of enBlocks) {
      expect(block).not.toMatch(/(?<!\*)\*(?!\*)/u);
      expect((block.match(/\*\*/gu) ?? []).length % 2).toBe(0);
    }
    const enSections = buildCopyReferenceSections(enBook);
    const enProj = projectCopyReferenceSection(enBook, enSections[0]);
    expect(enProj.lines[0].align).toBe('center');
    const enTyped = enBlocks.map(copySourceText).join(' ');
    const enSplit = splitChapterCopyIntoBlocks(enBlocks, enTyped, 0);
    expect(copyingChapterCompletion(enBlocks, enSplit).accepted).toBe(true);
    expect(copyingChapterReachedEnd(enBlocks, enSplit)).toBe(true);
  });
});

describe('Full 1-biến audit of Kinh Diệu Pháp Liên Hoa (28 phẩm, 535 blocks)', () => {
  it('completes all 28 chapters in both Normal and Ghost modes with 0 errors (VI & EN)', () => {
    const phapHoaVi = getCopyBook('phap-hoa', undefined, 'vi')!;
    const phapHoaEn = getCopyBook('phap-hoa', undefined, 'en')!;
    const phapHoaLayouts = (layoutsJson as Record<string, CopyBook['layouts']>)['phap-hoa'];

    expect(phapHoaVi.chapters).toHaveLength(28);
    expect(phapHoaEn.chapters).toHaveLength(28);

    const viSections = buildCopyReferenceSections(phapHoaVi);
    expect(viSections).toHaveLength(28);

    let totalViBlocks = 0;
    for (let chIdx = 0; chIdx < phapHoaVi.chapters.length; chIdx++) {
      const chapter = phapHoaVi.chapters[chIdx];
      totalViBlocks += chapter.blocks.length;

      // 1. Project layout + Ghost rendering
      const proj = projectCopyReferenceSection(phapHoaVi, viSections[chIdx], phapHoaLayouts);
      const sentences = copyReferenceSectionSentences(proj);
      const fullTyped = chapter.blocks.map(copySourceText).join(' ');

      const ghostLines = formatGhostRuns(sentences, fullTyped);
      expect(ghostLines.length).toBeGreaterThan(0);

      // 2. Split continuous chapter text back into blocks (as RichCopyEditor does)
      const split = splitChapterCopyIntoBlocks(chapter.blocks, fullTyped, 0);
      expect(split).toHaveLength(chapter.blocks.length);
      expect(copyingChapterCompletion(chapter.blocks, split).accepted).toBe(true);
      expect(copyingChapterReachedEnd(chapter.blocks, split)).toBe(true);

      const completion = copyingChapterCompletion(chapter.blocks, split);
      expect(completion.accepted).toBe(true);
      expect(completion.percent).toBe(100);

      // 3. Compare every single block with full=true (0 review issues)
      for (let b = 0; b < chapter.blocks.length; b++) {
        const res = compareCopy(chapter.blocks[b], split[b], true);
        expect(res.complete, `VI Phẩm ${chapter.number} block ${b}`).toBe(true);
        expect(res.issues, `VI Phẩm ${chapter.number} block ${b}`).toEqual([]);
      }
    }
    expect(totalViBlocks).toBe(535);

    // EN 28 chapters sanity (including Ch 3 block 43 with unclosed "(")
    expect(maskParenthesizedNotes('abc (unclosed def (3 lần) ghi').replace(/\s+/g, ' ').trim()).toBe('abc (unclosed def ghi');
    const enSections = buildCopyReferenceSections(phapHoaEn);
    expect(enSections).toHaveLength(28);
    for (let chIdx = 0; chIdx < phapHoaEn.chapters.length; chIdx++) {
      const chapter = phapHoaEn.chapters[chIdx];
      projectCopyReferenceSection(phapHoaEn, enSections[chIdx]);
      const fullTyped = chapter.blocks.map(copySourceText).join(' ');
      const split = splitChapterCopyIntoBlocks(chapter.blocks, fullTyped, 0);
      expect(copyingChapterCompletion(chapter.blocks, split).accepted, `EN Ch ${chapter.number}`).toBe(true);
      expect(copyingChapterReachedEnd(chapter.blocks, split), `EN Ch ${chapter.number}`).toBe(true);
    }
  });

  it('completes 1 full biến lifecycle: ensure -> 28 chapters complete -> recordCompletedBookCopy (idempotent) -> finishRun -> Run #2 + archive', async () => {
    const phapHoa = getCopyBook('phap-hoa', undefined, 'vi')!;
    const store = createMemoryBookRunStore();
    const runs = createCopyBookRuns(store);
    const scope = 'guest';

    // 1. Initialize Run #1
    const initial = await runs.ensure(scope, phapHoa);
    expect(initial.complete).toBe(false);
    expect(initial.drafts).toHaveLength(28);
    expect(initial.previousRuns).toHaveLength(0);

    // 2. Write completed drafts for all 28 chapters
    for (let i = 0; i < phapHoa.chapters.length; i++) {
      const ch = phapHoa.chapters[i];
      const key = copyDraftKey(scope, phapHoa.id, ch.number, phapHoa.version);
      const draft = initial.drafts[i];
      const fullTyped = ch.blocks.map(copySourceText).join(' ');
      const split = splitChapterCopyIntoBlocks(ch.blocks, fullTyped, 0);
      store.map.set(key, {
        ...draft,
        texts: split,
        block: ch.blocks.length - 1,
        revision: 1,
      });
    }

    // 3. Re-read book snapshot: must be 100% complete
    const completedSnapshot = await runs.read(scope, phapHoa);
    expect(completedSnapshot).not.toBeNull();
    expect(completedSnapshot!.complete).toBe(true);
    expect(
      phapHoa.chapters.every((ch, idx) =>
        copyingChapterReachedEnd(ch.blocks, completedSnapshot!.drafts[idx].texts)),
    ).toBe(true);

    // 4. Record completion into PracticeStorage (and verify idempotency)
    const storageLike = createMemoryStorageLike();
    const firstRecorded = recordCompletedBookCopy(
      storageLike,
      phapHoa,
      completedSnapshot!.drafts,
      completedSnapshot!.runId,
      new Date('2026-12-06T14:00:00.000Z'),
    );
    expect(firstRecorded).toBe(true);

    const duplicateRecorded = recordCompletedBookCopy(
      storageLike,
      phapHoa,
      completedSnapshot!.drafts,
      completedSnapshot!.runId,
      new Date('2026-12-06T14:05:00.000Z'),
    );
    expect(duplicateRecorded).toBe(false);

    const logs = getPracticeStorage(storageLike).getLogs();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      type: 'Chép kinh',
      count: 1,
      note: phapHoa.title,
    });

    // 5. Restart / Finish Run #1 -> Start Run #2 and verify archive
    const run2 = await runs.startNewRun(scope, phapHoa);
    expect(run2.runId).not.toBe(completedSnapshot!.runId);
    expect(run2.previousRuns).toHaveLength(1);
    expect(run2.previousRuns[0].runId).toBe(completedSnapshot!.runId);
    expect(run2.complete).toBe(false);
    expect(run2.drafts.every(d => d.texts.every(t => t === ''))).toBe(true);

    // Verify archived drafts for Phẩm 1 and Phẩm 28 exist in store
    const run1Ch1Key = `${copyDraftKey(scope, phapHoa.id, 1, phapHoa.version)}:run:${completedSnapshot!.drafts[0].runId}`;
    const run1Ch28Key = `${copyDraftKey(scope, phapHoa.id, 28, phapHoa.version)}:run:${completedSnapshot!.drafts[27].runId}`;
    expect(store.map.has(run1Ch1Key)).toBe(true);
    expect(store.map.has(run1Ch28Key)).toBe(true);
  });

  it('transitions finishCopying(true) directly to step="mode" at chapter 1 without calling startAfterFinish() while restarting=true', () => {
    const pageSource = readFileSync('src/routes/tu-tap/chep-kinh/+page.svelte', 'utf8');
    const fnMatch = pageSource.match(/async function finishCopying\(completed = false\)[\s\S]*?finally \{ if \(current === ticket\) restarting = false; \}\s*\}/u);
    expect(fnMatch).not.toBeNull();
    const fnBody = fnMatch![0];
    expect(fnBody).not.toContain('await startAfterFinish()');
    expect(fnBody).toContain("step = completed ? 'mode' : 'ended'");
    expect(fnBody).toContain('const nextChapter = completed ? 1 : chapterNumber');
  });
});
