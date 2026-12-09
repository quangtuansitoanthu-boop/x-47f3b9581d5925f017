import { describe, expect, it } from 'vitest';
import {
  LOCALE_COOKIE_NAME,
  isCrawlerOrPreviewUserAgent,
  readLocaleCookie,
  resolveInitialWebLocale,
} from '../../src/lib/domain/web-locale';

describe('web locale resolution', () => {
  it('defaults to Vietnamese for Vietnam, unknown, Tor, and local requests', () => {
    for (const country of ['VN', 'vn', 'XX', 'T1', '', null, undefined, 'INVALID']) {
      expect(resolveInitialWebLocale({
        country,
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0',
      })).toBe('vi');
    }
  });

  it('auto-switches to English for non-Vietnam browser visitors', () => {
    for (const country of ['US', 'au', 'SG', 'JP', 'FR', 'GB']) {
      expect(resolveInitialWebLocale({
        country,
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15',
      })).toBe('en');
    }
  });

  it('honors explicit user cookie over IP geolocation', () => {
    expect(readLocaleCookie(`foo=1; ${LOCALE_COOKIE_NAME}=vi; bar=2`)).toBe('vi');
    expect(readLocaleCookie(`${LOCALE_COOKIE_NAME}=en`)).toBe('en');
    expect(readLocaleCookie(`${LOCALE_COOKIE_NAME}=fr`)).toBeNull();

    expect(resolveInitialWebLocale({
      country: 'US',
      cookieHeader: `${LOCALE_COOKIE_NAME}=vi`,
      userAgent: 'Mozilla/5.0 Chrome/130.0.0.0',
    })).toBe('vi');

    expect(resolveInitialWebLocale({
      country: 'VN',
      cookieHeader: `${LOCALE_COOKIE_NAME}=en`,
      userAgent: 'Mozilla/5.0 Chrome/130.0.0.0',
    })).toBe('en');
  });

  it('honors explicit urlLang parameter above cookie and IP', () => {
    expect(resolveInitialWebLocale({
      urlLang: 'en',
      country: 'VN',
      cookieHeader: `${LOCALE_COOKIE_NAME}=vi`,
      userAgent: 'Googlebot/2.1 (+http://www.google.com/bot.html)',
    })).toBe('en');

    expect(resolveInitialWebLocale({
      urlLang: 'vi',
      country: 'US',
      cookieHeader: `${LOCALE_COOKIE_NAME}=en`,
      userAgent: 'Mozilla/5.0 Chrome/130.0.0.0',
    })).toBe('vi');
  });

  it('keeps search and social preview crawlers on Vietnamese from foreign IPs', () => {
    for (const ua of [
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      'ZaloPC/24.0',
      'Twitterbot/1.0',
      'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    ]) {
      expect(isCrawlerOrPreviewUserAgent(ua)).toBe(true);
      expect(resolveInitialWebLocale({ country: 'US', userAgent: ua })).toBe('vi');
    }

    expect(isCrawlerOrPreviewUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15')).toBe(false);
  });
});
