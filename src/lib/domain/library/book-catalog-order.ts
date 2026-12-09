import type { LibraryArticle } from '$lib/components/library/article';
import { compareContentRecency } from '$lib/domain/content-recency';
import { FACEBOOK_TUYEN_TAP_BOOK_ID } from './popularity';

/** Giữ toàn bộ sách hợp lệ; ngày cập nhật không được thay thứ hạng lượt xem. */
export function orderBookCatalog(articles: readonly LibraryArticle[]): LibraryArticle[] {
  const seen = new Set<string>();
  const ranked = articles.filter((article) => {
    if (seen.has(article.id)) return false;
    seen.add(article.id);
    return true;
  }).sort((a, b) => (b.viewCount ?? 0) - (a.viewCount ?? 0)
    || Number(b.featured) - Number(a.featured) || a.id.localeCompare(b.id));

  // Chỉ ghim tuyển tập nếu sách có trong tập đã qua kiểm tra quyền/bộ lọc.
  const facebookIndex = ranked.findIndex((article) => article.id === FACEBOOK_TUYEN_TAP_BOOK_ID);
  if (facebookIndex > 1) {
    const [facebook] = ranked.splice(facebookIndex, 1);
    ranked.splice(1, 0, facebook);
  }
  return ranked;
}

const SERIES_VOLUME_RE = /^(.*?)(?:\s*[-–—:·,|]\s*|\s+)(?:tập|tap|quyển|quyen|phần|phan|vol\.?|volume|part|book)\s*0*(\d+)\b.*$/iu;

function foldNoMark(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function foldAccented(value: string): string {
  return value
    .toLocaleLowerCase('vi')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function wordsOf(folded: string): string[] {
  return folded ? folded.split(/\s+/) : [];
}

function tokenMatchesWords(token: string, words: readonly string[]): boolean {
  if (/^\d+$/u.test(token)) {
    const target = Number(token);
    return words.some((word) => /^\d+$/u.test(word) && Number(word) === target);
  }
  return words.some((word) => word.startsWith(token));
}

function wordBoundaryPhrasePos(foldedHaystack: string, phrase: string): number {
  if (!foldedHaystack || !phrase) return -1;
  if (foldedHaystack.startsWith(phrase)) return 0;
  const idx = (` ${foldedHaystack}`).indexOf(` ${phrase}`);
  return idx >= 0 ? idx : -1;
}

function firstMatchingWordIndex(foldedHaystack: string, tokens: readonly string[]): number {
  let best = Number.MAX_SAFE_INTEGER;
  for (const token of tokens) {
    const pos = wordBoundaryPhrasePos(foldedHaystack, token);
    if (pos >= 0 && pos < best) best = pos;
  }
  return best === Number.MAX_SAFE_INTEGER ? 9999 : best;
}

function extractSeriesVolume(title: string, fallbackTitle = ''): { seriesKey: string; volume: number | null } {
  for (const candidate of [title, fallbackTitle]) {
    const trimmed = candidate.trim();
    if (!trimmed) continue;
    const match = SERIES_VOLUME_RE.exec(trimmed);
    if (match) {
      const seriesKey = foldNoMark(match[1]);
      if (seriesKey) return { seriesKey, volume: Number(match[2]) };
    }
  }
  return { seriesKey: foldNoMark(title || fallbackTitle), volume: null };
}

/**
 * Tìm kiếm và xếp hạng sách theo độ liên quan (tiêu đề trước, tóm tắt sau),
 * khớp theo ranh giới từ và sắp xếp các tập cùng bộ tăng dần (Tập 1 → Tập 8 → ...).
 */
export function searchAndRankBooks(articles: readonly LibraryArticle[], rawQuery: string): LibraryArticle[] {
  const seen = new Set<string>();
  const unique = articles.filter((article) => {
    if (seen.has(article.id)) return false;
    seen.add(article.id);
    return true;
  });

  const normQuery = foldNoMark(rawQuery);
  const tokens = wordsOf(normQuery);
  if (!tokens.length) return unique;

  const accentedQuery = foldAccented(rawQuery);
  const hasDiacritics = accentedQuery !== normQuery;

  interface RankedBook {
    article: LibraryArticle;
    tier: number;
    titlePos: number;
    seriesKey: string;
    volume: number | null;
  }

  const matched: RankedBook[] = [];
  const seriesMaxViews = new Map<string, number>();

  for (const article of unique) {
    const titleAccented = foldAccented(article.title);
    const titleNoMark = foldNoMark(article.title);
    const origTitleNoMark = foldNoMark(article.originalTitle ?? '');
    const titleWords = wordsOf(titleNoMark);
    const origTitleWords = wordsOf(origTitleNoMark);

    let tier = 0;
    let titlePos = 9999;

    if (
      hasDiacritics
      && (titleAccented === accentedQuery
        || titleAccented.startsWith(`${accentedQuery} `)
        || titleAccented.startsWith(accentedQuery))
    ) {
      tier = 600;
      titlePos = 0;
    } else if (titleNoMark.startsWith(normQuery) || (origTitleNoMark && origTitleNoMark.startsWith(normQuery))) {
      tier = 500;
      titlePos = 0;
    } else {
      const posPrimary = wordBoundaryPhrasePos(titleNoMark, normQuery);
      const posOrig = origTitleNoMark ? wordBoundaryPhrasePos(origTitleNoMark, normQuery) : -1;
      const bestPhrasePos = posPrimary >= 0 && posOrig >= 0
        ? Math.min(posPrimary, posOrig)
        : Math.max(posPrimary, posOrig);
      if (bestPhrasePos >= 0) {
        tier = 400;
        titlePos = bestPhrasePos;
      } else if (
        tokens.every((token) => tokenMatchesWords(token, titleWords))
        || (origTitleWords.length > 0 && tokens.every((token) => tokenMatchesWords(token, origTitleWords)))
      ) {
        tier = 300;
        titlePos = tokens.every((token) => tokenMatchesWords(token, titleWords))
          ? firstMatchingWordIndex(titleNoMark, tokens)
          : firstMatchingWordIndex(origTitleNoMark, tokens);
      } else {
        const authorTagWords = wordsOf(foldNoMark([
          article.author,
          article.originalAuthor ?? '',
          ...article.tags,
        ].join(' ')));
        if (tokens.every((token) => tokenMatchesWords(token, authorTagWords))) {
          tier = 200;
        } else {
          const allWords = wordsOf(foldNoMark([
            article.title,
            article.originalTitle ?? '',
            article.author,
            article.originalAuthor ?? '',
            ...article.tags,
            article.summary,
            article.originalSummary ?? '',
          ].join(' ')));
          if (tokens.every((token) => tokenMatchesWords(token, allWords))) {
            tier = 100;
          }
        }
      }
    }

    if (tier === 0) continue;
    const { seriesKey, volume } = extractSeriesVolume(article.title, article.originalTitle ?? '');
    const views = article.viewCount ?? 0;
    const prevMax = seriesMaxViews.get(seriesKey) ?? 0;
    if (views > prevMax) seriesMaxViews.set(seriesKey, views);
    matched.push({ article, tier, titlePos, seriesKey, volume });
  }

  matched.sort((a, b) => {
    if (b.tier !== a.tier) return b.tier - a.tier;
    if (a.titlePos !== b.titlePos) return a.titlePos - b.titlePos;
    if (a.seriesKey && a.seriesKey === b.seriesKey && a.volume !== null && b.volume !== null && a.volume !== b.volume) {
      return a.volume - b.volume;
    }
    const seriesDiff = (seriesMaxViews.get(b.seriesKey) ?? 0) - (seriesMaxViews.get(a.seriesKey) ?? 0);
    if (seriesDiff !== 0) return seriesDiff;
    const viewDiff = (b.article.viewCount ?? 0) - (a.article.viewCount ?? 0);
    if (viewDiff !== 0) return viewDiff;
    const featuredDiff = Number(b.article.featured) - Number(a.article.featured);
    if (featuredDiff !== 0) return featuredDiff;
    const recencyDiff = compareContentRecency(a.article, b.article);
    if (recencyDiff !== 0) return recencyDiff;
    return a.article.id.localeCompare(b.article.id);
  });

  return matched.map((item) => item.article);
}
