import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const VI_STRICT_RE = /[ăơưđĂƠƯĐảãạằắẳẵặầấẩẫậẻẽẹềếểễệỉĩịỏõọồốổỗộờớởỡợủũụừứửữựỳýỷỹỵẢÃẠẰẮẲẴẶẦẤẨẪẬẺẼẸỀẾỂỄỆỈĨỊỎÕỌỒỐỔỖỘỜỚỞỠỢỦŨỤỪỨỬỮỰỲÝỶỸỴ]/u;
const BAD_ARTIFACTS_RE = /(?:Professors Dust Direction Orchid|Scold-duyệt|Homage to being đát forgive|Uncle Lang Nghiem|d o ng l ù c|\bNam mô\b|\bChí Tâm Đảnh Lễ\b|slap dat tha|black out dat na|punishing emperor|bhida yak|red tiger dolo|ruoi powder|ruoi chanh|Mausoleum Mantra|Mausoleum Sutra|INDIAN DARANI PRESENTATION|BUDDHA'S ANONYMOUS DARANI|bachata proclaimed|YOU MUST RESPECT THE MONK SERIOUSLY)/iu;

function stripHtml(html: string): string {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

describe('English book packs are free of leftover Vietnamese', () => {
  it('has no Vietnamese-specific characters or MT artifacts in chapters-en', () => {
    const dir = 'static/offline-data/chapters-en';
    const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
    const failures: string[] = [];

    for (const file of files) {
      const chapters = JSON.parse(readFileSync(`${dir}/${file}`, 'utf8')) as Array<{
        tieu_de?: string;
        tom_tat?: string;
        noi_dung?: string;
      }>;
      chapters.forEach((ch, idx) => {
        const title = String(ch.tieu_de || '');
        const summary = String(ch.tom_tat || '');
        const body = stripHtml(ch.noi_dung || '');
        for (const [field, text] of [['title', title], ['summary', summary], ['body', body]] as const) {
          if (VI_STRICT_RE.test(text) || BAD_ARTIFACTS_RE.test(text)) {
            failures.push(`${file}#${idx + 1}(${field})`);
            break;
          }
        }
      });
    }

    expect(failures).toEqual([]);
  });

  it('has no Vietnamese-specific characters in articles-en.json and offline-books-en.json', () => {
    const articles = JSON.parse(readFileSync('static/offline-data/articles-en.json', 'utf8')) as Record<
      string,
      { tieu_de?: string; noi_dung?: string }
    >;
    const articleFailures: string[] = [];
    for (const [id, row] of Object.entries(articles)) {
      const combined = `${row.tieu_de || ''} ${stripHtml(row.noi_dung || '')}`;
      if (VI_STRICT_RE.test(combined)) articleFailures.push(id);
    }
    expect(articleFailures).toEqual([]);

    const meta = JSON.parse(readFileSync('src/lib/data/offline-books-en.json', 'utf8')) as Record<
      string,
      { title?: string; author?: string; summary?: string }
    >;
    const metaFailures: string[] = [];
    for (const [id, row] of Object.entries(meta)) {
      const combined = `${row.title || ''} ${row.author || ''} ${row.summary || ''}`;
      if (VI_STRICT_RE.test(combined)) metaFailures.push(id);
    }
    expect(metaFailures).toEqual([]);
  });

  it('has no Vietnamese-specific characters in English scripture-copying editions', () => {
    const failures: string[] = [];
    for (const id of ['dia-tang', 'phap-hoa', 'lang-nghiem', 'duoc-su', 'kim-cang']) {
      const raw = readFileSync(`src/lib/data/scripture-copying/${id}-en.json`, 'utf8');
      if (VI_STRICT_RE.test(raw)) failures.push(`${id}-en.json`);
    }
    expect(failures).toEqual([]);
  });
});
