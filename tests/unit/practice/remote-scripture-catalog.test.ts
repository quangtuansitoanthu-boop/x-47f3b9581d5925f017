import { describe, expect, it, vi } from 'vitest';
import seed from '../../../src/lib/data/remote-scriptures-catalog.json';
import { fetchPracticeCatalog } from '../../../src/lib/browser/content-catalogs';
import { getCanonicalVietnameseArticle, getEnglishBookMeta, hasEnglishChapters, isMachineTranslatedEnglish } from '../../../src/lib/domain/library/localized-article';
import { remoteScriptureCopy } from '../../../src/lib/i18n/remote-scriptures';

describe('remote scripture catalog presentation', () => {
  it('adds only small remote metadata while preserving existing practice entries and fetching no pack', async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL) => new Response(JSON.stringify([
      { id: 'legacy-scripture', tieu_de: 'KINH ĐÃ CÓ', danh_muc: 'KINH PHẬT' },
    ]), { headers: { 'content-type': 'application/json' } }));
    const rows = await fetchPracticeCatalog(fetcher);
    expect(rows.map(row => row.id)).toEqual(expect.arrayContaining(['legacy-scripture', ...seed.books.map(book => book.id)]));
    expect(rows.filter(row => seed.books.some(book => book.id === row.id))).toHaveLength(seed.books.length);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(String(fetcher.mock.calls[0]?.[0])).not.toContain('/packs/');
  });

  it('includes only actual English editions when an English catalog is requested', async () => {
    const rows = await fetchPracticeCatalog(vi.fn(async () => new Response('[]')), undefined, 'en');
    expect(rows.map(row => row.id).sort()).toEqual(seed.books.filter(book => book.editions.en).map(book => book.id).sort());
    for (const row of rows) {
      const meta = seed.books.find(book => book.id === row.id)!.editions.en!;
      expect(row.title).toBe(meta.title);
      expect(row.author).toBe(meta.author);
      expect(row.imageUrl).toContain(meta.coverKey);
    }
  });

  it('uses original English availability and credits without marking the source edition as machine translated', () => {
    for (const book of seed.books) {
      expect(getCanonicalVietnameseArticle(book.id)?.title).toBe(book.editions.vi.title);
      expect(getEnglishBookMeta(book.id)?.title ?? null).toBe(book.editions.en?.title ?? null);
      expect(hasEnglishChapters(book.id)).toBe(Boolean(book.editions.en));
      expect(isMachineTranslatedEnglish(book.id)).toBe(false);
    }
    expect(Object.values(remoteScriptureCopy('en')).join(' ')).not.toMatch(/[ĐđăĂâÂêÊôÔơƠưƯạảấầẩẫậắằẳẵặẹẻẽếềểễệịỉĩọỏốồổỗộớờởỡợụủũứừửữựỳỵỷỹ]/u);
  });
});
