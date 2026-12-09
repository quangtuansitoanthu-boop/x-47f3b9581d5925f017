export type WebLocale = 'vi' | 'en';

export const LOCALE_COOKIE_NAME = 'tutam_locale';

const CRAWLER_OR_PREVIEW_UA_REGEX = /googlebot|bingbot|slurp|duckduckbot|baiduspider|yandexbot|facebookexternalhit|facebot|twitterbot|linkedinbot|whatsapp|telegrambot|discordbot|slackbot|zalo|applebot|pinterest/iu;

function normalizeLocale(value: string | null | undefined): WebLocale | null {
  const normalized = value?.trim().toLowerCase();
  if (normalized === 'en' || normalized === 'vi') return normalized;
  return null;
}

export function readLocaleCookie(cookieHeader: string | null | undefined): WebLocale | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const name = trimmed.slice(0, eq).trim();
    if (name !== LOCALE_COOKIE_NAME) continue;
    const rawValue = trimmed.slice(eq + 1).trim();
    try {
      return normalizeLocale(decodeURIComponent(rawValue));
    } catch {
      return normalizeLocale(rawValue);
    }
  }
  return null;
}

export function isCrawlerOrPreviewUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent) return false;
  return CRAWLER_OR_PREVIEW_UA_REGEX.test(userAgent);
}

/**
 * Xác định ngôn ngữ ban đầu cho bản Web mà không cần gọi D1 hay API ngoài:
 * 1. Tham số ?lang=vi|en (nếu có)
 * 2. Cookie tutam_locale do người dùng tự chọn
 * 3. Bot tìm kiếm / preview mạng xã hội luôn giữ 'vi' để bảo toàn SEO & thẻ chia sẻ tiếng Việt
 * 4. IP ngoài Việt Nam (cf-ipcountry khác 'VN', 'XX', 'T1') tự động sang 'en'; còn lại giữ 'vi'
 */
export function resolveInitialWebLocale(input: {
  urlLang?: string | null;
  cookieHeader?: string | null;
  country?: string | null;
  userAgent?: string | null;
}): WebLocale {
  const fromQuery = normalizeLocale(input.urlLang);
  if (fromQuery) return fromQuery;

  const fromCookie = readLocaleCookie(input.cookieHeader);
  if (fromCookie) return fromCookie;

  if (isCrawlerOrPreviewUserAgent(input.userAgent)) return 'vi';

  const country = input.country?.trim().toUpperCase() ?? '';
  if (!/^[A-Z]{2}$/u.test(country) || country === 'VN' || country === 'XX' || country === 'T1') {
    return 'vi';
  }
  return 'en';
}
