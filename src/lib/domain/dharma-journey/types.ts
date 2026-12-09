export interface JourneyBlock {
  kind: 'p' | 'heading' | 'term' | 'example' | 'picture';
  text: string;
  detail?: string;
  image?: string;
}

export interface JourneyScene {
  id: string;
  title: string;
  book: string;
  frame?: string;
  image: string;
  alt: string;
  blocks: JourneyBlock[];
  evidence: { quote: string; label: string }[];
}

export interface JourneyLesson {
  key: string;
  title: string;
  previousFirstScene?: string;
  opening?: { introduction: string; invitation: string };
  question: string;
  scenes: JourneyScene[];
}

export interface JourneySkeletonDay {
  key: string;
  title: string;
  previousFirstScene?: string;
  question: string;
  scenes: { id: string; title: string }[];
}

export interface JourneyPackDescriptor {
  pack: number;
  fromChapter: number;
  toChapter: number;
  key: string;
  bytes: number;
  sha256: string;
  headerTotalBytes: number;
}

export interface JourneyPackHeaderEntry {
  kind: 'art' | 'audio';
  path?: string;
  sceneId: string;
  offset: number;
  bytes: number;
  mime: string;
  sha256: string;
}

export interface JourneyPackHeader {
  version: 1;
  pack: number;
  fromChapter: number;
  toChapter: number;
  lessons: JourneyLesson[];
  entries: JourneyPackHeaderEntry[];
}

export const DHARMA_JOURNEY_PACK_MAGIC = 'TJPACK01';
export const TOTAL_JOURNEY_PACKS = 35;

export function getPackNumberForChapter(chapterOneBased: number): number {
  const safe = Math.max(1, Math.min(70, Math.trunc(chapterOneBased)));
  return Math.max(1, Math.min(TOTAL_JOURNEY_PACKS, Math.ceil(safe / 2)));
}

export function parseJourneyPackHeader(buffer: Uint8Array): JourneyPackHeader | null {
  if (buffer.byteLength < 12) return null;
  const magic = new TextDecoder().decode(buffer.subarray(0, 8));
  if (magic !== DHARMA_JOURNEY_PACK_MAGIC) return null;
  const headerLen = new DataView(buffer.buffer, buffer.byteOffset + 8, 4).getUint32(0, false);
  if (headerLen <= 0 || buffer.byteLength < 12 + headerLen) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(buffer.subarray(12, 12 + headerLen))) as JourneyPackHeader;
    if (parsed?.version !== 1 || !Array.isArray(parsed.lessons) || !Array.isArray(parsed.entries)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const VI_DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'] as const;

function vietnameseOrdinalWords(n: number): string {
  const num = Math.max(1, Math.trunc(n));
  if (num === 1) return 'nhất';
  if (num === 4) return 'tư';
  if (num < 10) return VI_DIGITS[num];
  if (num < 20) {
    const unit = num % 10;
    if (unit === 0) return 'mười';
    if (unit === 5) return 'mười lăm';
    return `mười ${VI_DIGITS[unit]}`;
  }
  if (num < 100) {
    const tens = Math.floor(num / 10);
    const unit = num % 10;
    const base = `${VI_DIGITS[tens]} mươi`;
    if (unit === 0) return base;
    if (unit === 1) return `${base} mốt`;
    if (unit === 4) return `${base} tư`;
    if (unit === 5) return `${base} lăm`;
    return `${base} ${VI_DIGITS[unit]}`;
  }
  if (num < 1000) {
    const hundreds = Math.floor(num / 100);
    const rem = num % 100;
    const base = `${VI_DIGITS[hundreds]} trăm`;
    if (rem === 0) return base;
    if (rem < 10) return `${base} linh ${rem === 4 ? 'tư' : VI_DIGITS[rem]}`;
    return `${base} ${vietnameseOrdinalWords(rem)}`;
  }
  const thousands = Math.floor(num / 1000);
  const rem = num % 1000;
  const base = `${thousands < 10 ? VI_DIGITS[thousands] : vietnameseOrdinalWords(thousands)} nghìn`;
  if (rem === 0) return base;
  if (rem < 100) return `${base} không trăm ${rem < 10 ? `linh ${VI_DIGITS[rem]}` : vietnameseOrdinalWords(rem)}`;
  return `${base} ${vietnameseOrdinalWords(rem)}`;
}

export function formatJourneyDayLabel(
  dayOneBased: number,
  locale: 'vi' | 'en' = 'vi',
  kind: 'day' | 'endDay' = 'day',
): string {
  const safeDay = Math.max(1, Math.trunc(dayOneBased));
  if (locale === 'en') {
    return kind === 'endDay' ? `End of chapter ${safeDay}` : `Chapter ${safeDay}`;
  }
  const ordinal = vietnameseOrdinalWords(safeDay);
  return kind === 'endDay' ? `Cuối chương thứ ${ordinal}` : `Chương thứ ${ordinal}`;
}

export function getSceneMidArtIndex(blocks: readonly JourneyBlock[]): number {
  if (blocks.length <= 1) return blocks.length;
  const afterParagraphs: number[] = [];
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i]?.kind === 'p') afterParagraphs.push(i + 1);
  }
  if (!afterParagraphs.length) return Math.max(1, Math.floor(blocks.length / 2));
  const middle = afterParagraphs[Math.max(0, Math.floor(afterParagraphs.length / 2) - 1)]!;
  if (blocks[middle]?.kind !== 'picture') return middle;
  // When every paragraph already ends in an inset, let prose separate the first two paintings.
  return afterParagraphs.find(index => blocks[index]?.kind !== 'picture') ?? 0;
}
