import type { AppLocale } from './translations';

const copy = {
  vi: {
    title: 'Tải để đọc ngoại tuyến',
    download: 'Tải và đọc',
    cancel: 'Hủy tải',
    close: 'Đóng',
    retry: 'Thử lại',
    hint: 'Tải một lần. Lần sau mở đọc không cần mạng.',
    vietnamese: 'Tiếng Việt',
    bilingual: 'Tiếng Việt + English',
    progress: 'Tiến độ tải bộ kinh',
    offline: 'Cần kết nối mạng để tải bộ kinh lần đầu.',
    failed: 'Chưa tải được. Hãy kiểm tra kết nối và thử lại.',
    storage: 'Thiết bị chưa thể lưu ngoại tuyến. Hãy kiểm tra bộ nhớ và thử lại.',
    unavailable: 'Bộ kinh này chưa có bản tiếng Anh.',
    cover: 'Bìa kinh',
  },
  en: {
    title: 'Download for offline reading',
    download: 'Download and read',
    cancel: 'Cancel download',
    close: 'Close',
    retry: 'Retry',
    hint: 'Download once. Read again without a connection.',
    vietnamese: 'Vietnamese',
    bilingual: 'Vietnamese + English',
    progress: 'Scripture download progress',
    offline: 'Connect to the internet to download this scripture for the first time.',
    failed: 'Download failed. Check your connection and try again.',
    storage: 'This device could not save the offline copy. Check available storage and try again.',
    unavailable: 'An English edition of this scripture is not available yet.',
    cover: 'Scripture cover',
  },
} as const;

export function remoteScriptureCopy(locale: AppLocale) { return copy[locale]; }

export function formatScriptureBytes(bytes: number, locale: AppLocale): string {
  return `${new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
    maximumFractionDigits: 2,
  }).format(Math.max(0, bytes) / 1_000_000)} MB`;
}

export function remoteScriptureError(cause: unknown, locale: AppLocale): string {
  const text = remoteScriptureCopy(locale);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return text.offline;
  const name = cause instanceof Error ? cause.name : '';
  const message = cause instanceof Error ? cause.message : '';
  return /quota|storage|cache|indexeddb/iu.test(`${name} ${message}`) ? text.storage : text.failed;
}
