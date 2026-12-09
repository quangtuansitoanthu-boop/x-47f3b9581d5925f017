import type { RemoteScriptureBook, RemoteScriptureLocale } from '$lib/contracts/remote-scriptures';

// Nhãn thư mục cho bản Việt, không khai báo rằng các bộ này đã có kinh văn Anh.
const vietnameseEditionLabels: Readonly<Record<string, string>> = {
  'kinh-tang-chi-bo': 'AṄGUTTARA NIKĀYA (VIETNAMESE EDITION)',
  'kinh-tuong-ung-bo': 'SAṂYUTTA NIKĀYA (VIETNAMESE EDITION)',
  'kinh-trung-a-ham': 'MADHYAMA ĀGAMA (VIETNAMESE EDITION)',
  'kinh-tap-a-ham': 'SAṂYUKTA ĀGAMA (VIETNAMESE EDITION)',
  'kinh-tang-nhat-a-ham': 'EKOTTARIKA ĀGAMA (VIETNAMESE EDITION)',
  'kinh-na-tien-cao-huu-dinh': 'NĀGASENA DIALOGUES — CAO HUU DINH (VIETNAMESE EDITION)',
  'kinh-ty-khuu-na-tien-thien-nhut': 'NĀGASENA DIALOGUES — THIEN NHUT (VIETNAMESE EDITION)',
};

/** Chỉ đổi nhãn thống kê R2; giữ nguyên dữ liệu, tên cũ và điều kiện có bản đọc Anh. */
export function remoteScriptureStatisticTitle(
  book: RemoteScriptureBook | null | undefined,
  currentTitle: string,
  locale: RemoteScriptureLocale,
  chantingLabel = false,
): string {
  if (locale !== 'en' || !book) return currentTitle;
  const suppliedLabel = typeof book.displayTitleEn === 'string' ? book.displayTitleEn.trim() : '';
  const title = book.editions.en?.title.trim() || suppliedLabel
    || vietnameseEditionLabels[book.id] || 'VIETNAMESE SCRIPTURE';
  return chantingLabel ? `CHANTING · ${title}` : title;
}
