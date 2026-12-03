import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadBundledPracticeMantra } from '../../../src/lib/browser/bundled-practice-mantras';
import { fetchEnglishChapters } from '../../../src/lib/browser/english-pack';

vi.mock('../../../src/lib/browser/english-pack', () => ({ fetchEnglishChapters: vi.fn() }));
const id = 'tt_nghi_thuc_tri_chu_bao_khiep_an';

describe('bundled practice manuscripts', () => {
  beforeEach(() => vi.clearAllMocks());
  it('reads both Vietnamese chapters without a data request', async () => {
    const result = await loadBundledPracticeMantra(id, 'vi');
    expect(result?.chapters).toHaveLength(2);
    expect(result?.chapters.every(chapter => chapter.noi_dung.length > 100)).toBe(true);
    expect(fetchEnglishChapters).not.toHaveBeenCalled();
  });
  it('uses the existing verified English package without sharing Vietnamese chapter text', async () => {
    vi.mocked(fetchEnglishChapters).mockResolvedValue(Response.json([
      { so_thu_tu: 1, tieu_de: 'Guidance', noi_dung: 'English guidance' },
      { so_thu_tu: 2, tieu_de: 'Practice', noi_dung: 'English practice' },
    ]));
    const result = await loadBundledPracticeMantra(id, 'en');
    expect(fetchEnglishChapters).toHaveBeenCalledExactlyOnceWith(`/offline-data/chapters-en/${id}.json`);
    expect(result?.detail.tocTitles).toEqual(['Guidance', 'Practice']);
    expect(result?.chapters.map(chapter => chapter.noi_dung)).toEqual(['English guidance', 'English practice']);
    expect(result?.detail.content).toBe('');
  });
  it('leaves ordinary articles and malformed English data to the existing reader', async () => {
    expect(await loadBundledPracticeMantra('unlisted-article', 'en')).toBeNull();
    expect(fetchEnglishChapters).not.toHaveBeenCalled();
    vi.mocked(fetchEnglishChapters).mockResolvedValue(Response.json([{ tieu_de: 'Missing text' }]));
    expect(await loadBundledPracticeMantra(id, 'en')).toBeNull();
  });

  it('includes complete Dedication of Merit (Hồi hướng) and Three Refuges in both VI and EN Bảo Khiếp Ấn manuscripts', async () => {
    const viResult = await loadBundledPracticeMantra(id, 'vi');
    expect(viResult?.chapters[0]?.noi_dung).toContain('Bước 4 · Hồi hướng và Tam tự quy y');
    const viRitual = viResult?.chapters[1]?.noi_dung ?? '';
    expect(viRitual).toContain('<h2>Hồi hướng • Hoàn mãn</h2>');
    expect(viRitual).toContain('KỆ HỒI HƯỚNG');
    expect(viRitual).toContain('TAM TỰ QUY Y');
    expect(viRitual).toContain('Nam mô A Di Đà Phật.');
    expect(viRitual).not.toContain('(C)');
    expect(viRitual).not.toMatch(/https?:\/\//i);

    const staticViChapters = JSON.parse(readFileSync(`static/offline-data/chapters/${id}.json`, 'utf8')) as Array<{ noi_dung: string }>;
    expect(staticViChapters[0]?.noi_dung).toContain('Bước 4 · Hồi hướng và Tam tự quy y');
    expect(staticViChapters[1]?.noi_dung).toContain('<h2>Hồi hướng • Hoàn mãn</h2>');

    const staticEnChapters = JSON.parse(readFileSync(`static/offline-data/chapters-en/${id}.json`, 'utf8')) as Array<{ noi_dung: string }>;
    expect(staticEnChapters[0]?.noi_dung).toContain('Step 4 · Dedication of merit and Three Refuges');
    const enRitual = staticEnChapters[1]?.noi_dung ?? '';
    expect(enRitual).toContain('<h2>Dedication of merit • Closing</h2>');
    expect(enRitual).toContain('Dedication verses');
    expect(enRitual).toContain('Three Refuges');
    expect(enRitual).toContain('Homage to Amitābha Buddha.');
  });

  it('fixes broken PDF line wraps, centers headings, and numbers all 282 mantra lines in Đại Tùy Cầu (VI + EN)', async () => {
    const dtcId = 'tt_nghi_thuc_tho_tri_chu_dai_tuy_cau'.replace('tho_tri_chu', 'tho_tri');
    const viResult = await loadBundledPracticeMantra(dtcId, 'vi');
    const viRitual = viResult?.chapters[1]?.noi_dung ?? '';

    expect(viRitual).toContain('Ngài là Đấng đến và đi như vậy');
    expect(viRitual).toContain('đạt đến sự sáng suốt hoàn toàn');
    expect(viRitual).toContain('Chính Pháp giải thoát, luôn tu tập');
    expect(viRitual).toContain('các Bậc Đạo Sư chân chính');
    expect(viRitual).toContain('tham muốn thấp hèn.');
    expect(viRitual).toContain('một tâm hồn chân thật.');
    expect(viRitual).toContain('QUẢNG BÁC VI TIẾU DIỆN MA NI KIM BẢO QUANG DIỄM CHIẾU DIỆU CAO DŨNG VƯƠNG NHƯ LAI');
    expect(viRitual).toContain('thực chứng Chính Pháp Giải Thoát');
    expect(viRitual).toContain('Cửu Huyền Thất Tổ');
    expect(viRitual).toContain('mau chóng đạt chính kiến.');
    expect(viRitual).toContain('<h3>Tán Thán Tam Bảo Thần Lực Diệt Tội Đà La Ni Chú</h3>');
    expect(viRitual).toContain('<h3>Phổ Thế Minh Phi Chân Ngôn</h3>');

    for (let i = 1; i <= 282; i++) {
      expect(viRitual).toContain(`<p><strong>${i}.</strong> `);
    }

    const staticViChapters = JSON.parse(readFileSync(`static/offline-data/chapters/${dtcId}.json`, 'utf8')) as Array<{ noi_dung: string }>;
    expect(staticViChapters[1]?.noi_dung).toContain('<p><strong>1.</strong> ');
    expect(staticViChapters[1]?.noi_dung).toContain('<p><strong>282.</strong> ');

    const staticEnChapters = JSON.parse(readFileSync(`static/offline-data/chapters-en/${dtcId}.json`, 'utf8')) as Array<{ noi_dung: string }>;
    const enRitual = staticEnChapters[1]?.noi_dung ?? '';
    expect(enRitual).not.toContain('*)NAMO');
    for (let i = 1; i <= 282; i++) {
      expect(enRitual).toContain(`<p><strong>${i}.</strong> `);
    }
  });
});
