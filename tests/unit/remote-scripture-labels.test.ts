import { describe, expect, it } from 'vitest';
import seed from '../../src/lib/data/remote-scriptures-catalog.json';
import type { RemoteScriptureBook } from '../../src/lib/contracts/remote-scriptures';
import { remoteScriptureStatisticTitle } from '../../src/lib/i18n/remote-scripture-labels';

const books: RemoteScriptureBook[] = seed.books;
function book(id: string): RemoteScriptureBook {
  const item = books.find(value => value.id === id);
  if (!item) throw new Error('Missing scripture fixture ' + id);
  return item;
}
const vietnameseOnly = [
  ['kinh-tang-chi-bo', 'AṄGUTTARA NIKĀYA (VIETNAMESE EDITION)'],
  ['kinh-tuong-ung-bo', 'SAṂYUTTA NIKĀYA (VIETNAMESE EDITION)'],
  ['kinh-trung-a-ham', 'MADHYAMA ĀGAMA (VIETNAMESE EDITION)'],
  ['kinh-tap-a-ham', 'SAṂYUKTA ĀGAMA (VIETNAMESE EDITION)'],
  ['kinh-tang-nhat-a-ham', 'EKOTTARIKA ĀGAMA (VIETNAMESE EDITION)'],
  ['kinh-na-tien-cao-huu-dinh', 'NĀGASENA DIALOGUES — CAO HUU DINH (VIETNAMESE EDITION)'],
  ['kinh-ty-khuu-na-tien-thien-nhut', 'NĀGASENA DIALOGUES — THIEN NHUT (VIETNAMESE EDITION)'],
] as const;

describe('new R2 scripture statistic labels', () => {
  it('uses the three actual English edition names and removes the complete Vietnamese activity prefix', () => {
    for (const id of ['kinh-42-chuong-vien-giac', 'kinh-bat-dai-nhan-giac-vien-giac', 'kinh-dai-thua-trang-nghiem-bao-vuong']) {
      const item = book(id);
      const english = item.editions.en;
      if (!english) throw new Error('Missing English fixture');
      const input = { ...item, displayTitleEn: 'ADMINISTRATIVE REFERENCE LABEL' };
      const raw = `TỤNG ${item.editions.vi.title}`;
      expect(remoteScriptureStatisticTitle(input, raw, 'en')).toBe(english.title);
      expect(remoteScriptureStatisticTitle(input, raw, 'en', true)).toBe(`CHANTING · ${english.title}`);
      expect(remoteScriptureStatisticTitle(input, 'Custom manual title', 'en')).toBe(english.title);
    }
  });

  it('keeps all seven Vietnamese-only editions distinct without claiming English reading content', () => {
    const labels = vietnameseOnly.map(([id, expected]) => {
      const item = book(id);
      expect(item.editions.en).toBeUndefined();
      const label = remoteScriptureStatisticTitle({ ...item, displayTitleEn: '' }, item.editions.vi.title, 'en');
      expect(label).toBe(expected);
      expect(item.editions.en).toBeUndefined();
      return label;
    });
    expect(new Set(labels).size).toBe(7); // Dashboard grouping by display name must not merge the books.
  });

  it('prefers curated manifest labels to the seven-entry fallback and accepts future references', () => {
    const item = book('kinh-tang-chi-bo');
    for (const id of [item.id, 'future-remote-reference']) {
      const input = { ...item, id, displayTitleEn: 'CURATED REFERENCE (VIETNAMESE EDITION)' };
      expect(remoteScriptureStatisticTitle(input, item.editions.vi.title, 'en')).toBe(input.displayTitleEn);
      expect(input.editions.en).toBeUndefined();
    }
  });

  it('preserves every old or manual title when the source is not a registered remote book', () => {
    for (const title of ['A custom dedication', 'TỤNG KINH CŨ', 'Lời nguyện riêng']) {
      expect(remoteScriptureStatisticTitle(null, title, 'en', true)).toBe(title);
      expect(remoteScriptureStatisticTitle(undefined, title, 'en')).toBe(title);
    }
  });

  it('leaves Vietnamese display names and activity prefixes exactly as stored', () => {
    const item = book('kinh-42-chuong-vien-giac');
    const raw = `TỤNG ${item.editions.vi.title}`;
    expect(remoteScriptureStatisticTitle(item, raw, 'vi', true)).toBe(raw);
    expect(remoteScriptureStatisticTitle(item, raw, 'vi')).toBe(raw);
  });
});
