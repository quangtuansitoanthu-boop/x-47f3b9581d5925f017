import { describe, expect, it } from 'vitest';
import type { LibraryArticle } from '../../src/lib/components/library/article';
import { FACEBOOK_TUYEN_TAP_BOOK_ID, mostViewedArticles } from '../../src/lib/domain/library/popularity';
import { orderBookCatalog, searchAndRankBooks } from '../../src/lib/domain/library/book-catalog-order';

function book(id: string, viewCount = 0, overrides: Partial<LibraryArticle> = {}): LibraryArticle {
  return {
    id, title: id, summary: '', content: '', category: 'KHÁC', tags: [], author: '', imageUrl: '',
    featured: false, publishedAt: '', hasTableOfContents: false, volumeCount: 0, status: 'Hoàn thành',
    pdfUrl: '', viewCount, ...overrides,
  };
}

describe('default book catalog order', () => {
  it('pins the most viewed book then the Facebook collection and ranks the full remaining catalog by views', () => {
    const newest = book('newest', 1, { updatedAt: '2099-01-01' });
    const facebook = book(FACEBOOK_TUYEN_TAP_BOOK_ID, 2);
    const input = [newest, book('third', 60), facebook, book('first', 100), book('second', 80)];
    expect(orderBookCatalog(input).map(item => item.id)).toEqual([
      'first', FACEBOOK_TUYEN_TAP_BOOK_ID, 'second', 'third', 'newest',
    ]);
    expect(input[0]).toBe(newest);
  });

  it('backfills the top ten from eligible rank eleven after an excluded title is removed upstream', () => {
    const ranked = Array.from({ length: 12 }, (_, index) => book(`rank-${index + 1}`, 100 - index));
    const eligible = ranked.filter(item => item.id !== 'rank-4');
    const result = orderBookCatalog(eligible);
    expect(result.slice(0, 10).map(item => item.id)).toEqual([
      'rank-1', 'rank-2', 'rank-3', 'rank-5', 'rank-6', 'rank-7', 'rank-8', 'rank-9', 'rank-10', 'rank-11',
    ]);
    expect(mostViewedArticles(eligible).map(item => item.id)).toEqual(result.slice(0, 10).map(item => item.id));
    expect(result).toHaveLength(11);
  });

  it('does not duplicate a Facebook collection that is already most viewed', () => {
    const input = [book('other', 3), book(FACEBOOK_TUYEN_TAP_BOOK_ID, 9)];
    expect(orderBookCatalog(input).map(item => item.id)).toEqual([FACEBOOK_TUYEN_TAP_BOOK_ID, 'other']);
  });

  it('preserves only eligible filtered inputs without injecting the Facebook book or extra books', () => {
    expect(orderBookCatalog([book('match-b', 2), book('match-a', 7)]).map(item => item.id)).toEqual(['match-a', 'match-b']);
    expect(orderBookCatalog([])).toEqual([]);
    expect(orderBookCatalog([book('only')]).map(item => item.id)).toEqual(['only']);
  });

  it('ranks missing view counts deterministically without using new update dates', () => {
    const missing = book('b', 0, { viewCount: undefined, updatedAt: '2099-01-01' });
    const input = [missing, book('a'), book('featured', 0, { featured: true })];
    expect(orderBookCatalog(input).map(item => item.id)).toEqual(['featured', 'a', 'b']);
  });

  it('keeps the first catalog entry for duplicate IDs without rendering duplicate keyed cards', () => {
    const first = book('same', 5);
    expect(orderBookCatalog([first, book('other', 1), book('same', 10)])).toEqual([first, book('other', 1)]);
  });
});

describe('searchAndRankBooks relevance & multi-volume ordering', () => {
  it('ranks all 8 BÁO ỨNG HIỆN ĐỜI volumes in order 1..8 first for "Bao ung" and excludes substring noise', () => {
    const catalog: LibraryArticle[] = [
      book('bu-2', 90, { title: 'BÁO ỨNG HIỆN ĐỜI - Tập 2', updatedAt: '2026-11-10T00:00:00Z' }),
      book('luan-hoi', 300, {
        title: 'LUÂN HỒI DU KÝ',
        summary: 'Lời cảnh báo chung nhưng nhiều người vẫn chưa tin.',
        updatedAt: '2026-11-09T00:00:00Z',
      }),
      book('am-luat-2', 250, {
        title: 'ÂM LUẬT VÔ TÌNH - TẬP 2',
        summary: 'Tam bảo hộ trì chúng sinh nhưng cần giữ giới.',
        updatedAt: '2026-11-09T00:00:00Z',
      }),
      book('summary-only', 500, {
        title: 'CHUYỆN NHÂN QUẢ XƯA',
        summary: 'Tổng hợp chuyện nhân quả báo ứng rõ ràng.',
        updatedAt: '2026-11-12T00:00:00Z',
      }),
      book('bu-6', 10, { title: 'BÁO ỨNG HIỆN ĐỜI - Tập 6', updatedAt: '2026-06-13T00:00:00Z' }),
      book('bu-3', 20, { title: 'BÁO ỨNG HIỆN ĐỜI - Tập 3', updatedAt: '2026-06-13T00:00:00Z' }),
      book('bu-8', 5, { title: 'BÁO ỨNG HIỆN ĐỜI - Tập 8', updatedAt: '2026-06-12T00:00:00Z' }),
      book('bu-1', 120, { title: 'BÁO ỨNG HIỆN ĐỜI - Tập 1', updatedAt: '2026-06-11T00:00:00Z' }),
      book('bu-5', 15, { title: 'BÁO ỨNG HIỆN ĐỜI - Tập 5', updatedAt: '2026-06-12T00:00:00Z' }),
      book('bu-7', 8, { title: 'BÁO ỨNG HIỆN ĐỜI - Tập 7', updatedAt: '2026-06-11T00:00:00Z' }),
      book('bu-4', 18, { title: 'BÁO ỨNG HIỆN ĐỜI - Tập 4', updatedAt: '2026-06-12T00:00:00Z' }),
    ];

    for (const q of ['Bao ung', 'báo ứng']) {
      const ids = searchAndRankBooks(catalog, q).map(item => item.id);
      expect(ids).toEqual([
        'bu-1', 'bu-2', 'bu-3', 'bu-4', 'bu-5', 'bu-6', 'bu-7', 'bu-8',
        'summary-only',
      ]);
    }
  });

  it('ranks the requested volume #1 for "bao ung tap 5" without matching volume 1 or 15', () => {
    const catalog: LibraryArticle[] = [
      book('bu-1', 100, { title: 'BÁO ỨNG HIỆN ĐỜI - Tập 1', summary: 'Ghi chép 5 năm tu học.' }),
      book('bu-15', 80, { title: 'BÁO ỨNG HIỆN ĐỜI - Tập 15' }),
      book('bu-5', 20, { title: 'BÁO ỨNG HIỆN ĐỜI - Tập 5' }),
    ];
    const ids = searchAndRankBooks(catalog, 'bao ung tap 5').map(item => item.id);
    expect(ids[0]).toBe('bu-5');
    expect(ids).not.toContain('bu-15');
  });

  it('orders multi-volume series numerically up to 10 (1..10, never 1, 10, 2)', () => {
    const shuffled = [10, 2, 1, 9, 3, 8, 4, 7, 5, 6].map(n =>
      book(`q-${n}`, 100 - n, { title: `Kinh Lăng Nghiêm Lược Giảng - Quyển ${n}` })
    );
    expect(searchAndRankBooks(shuffled, 'lang nghiem').map(item => item.id)).toEqual(
      Array.from({ length: 10 }, (_, i) => `q-${i + 1}`)
    );
  });
});
