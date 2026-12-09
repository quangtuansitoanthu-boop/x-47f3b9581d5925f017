import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import course from '../../../src/lib/domain/dharma-journey/course.json';
import type { JourneyLesson } from '../../../src/lib/domain/dharma-journey/content';

it('opens the shared birth and palace lesson with an introduction and Quang Từ’s invitation', () => {
  const [first, ...rest] = course as JourneyLesson[];
  expect(first.opening?.introduction).toContain('Phật giáo');
  expect(first.opening?.invitation).toContain('Quang Từ');
  const originalScenes = [
    'xu-thich-ca', 'lam-ty-ni', 'asita', 'di-mau', 'learning-letters', 'tuoi-tho', 'thanh-hon', 'la-hau-la'
  ];
  expect(first.scenes[0].id).toBe(originalScenes[0]);
  expect(first.scenes.map(scene => scene.id).filter(id => originalScenes.includes(id))).toEqual(originalScenes);
  expect(rest.every(day => !day.opening)).toBe(true);
});

it('provides at least three distinct offline illustrations in each scene and at least twenty-four per day', () => {
  expect(course).toHaveLength(70);
  const ids = new Set<string>();
  const artwork = new Set<string>();
  for (const day of course as JourneyLesson[]) {
    const dailyArtwork = [];
    expect(day.scenes.length, day.title).toBeGreaterThanOrEqual(8);
    const narrativeLength = day.scenes.flatMap(scene => scene.blocks)
      .filter(block => block.kind === 'p')
      .reduce((total, paragraph) => total + paragraph.text.trim().split(/\s+/u).length, 0);
    expect(narrativeLength, day.title).toBeGreaterThanOrEqual(2150);
    expect(day.question).toMatch(/^Sau khi xem và đọc hết .+cảm nghĩ gì\s*\?$/);
    for (const key of [day.key, ...day.scenes.map(scene => scene.id)]) {
      expect(ids.has(key), key).toBe(false);
      ids.add(key);
    }
    for (const scene of day.scenes) {
      expect(scene.blocks.filter(block => block.kind === 'p' && block.text.trim()).length, scene.id).toBeGreaterThan(0);
      expect(scene.evidence.some(source => source.quote.trim() && source.label.trim()), scene.id).toBe(true);
      dailyArtwork.push({ path: scene.image, alt: scene.alt });
      const insets = scene.blocks.filter(block => block.kind === 'picture');
      expect(insets.length, scene.id).toBeGreaterThanOrEqual(2);
      for (const block of insets) {
        expect(block.detail?.trim(), scene.id).toBeTruthy();
        dailyArtwork.push({ path: block.image ?? '', alt: block.text });
      }
    }
    expect(dailyArtwork.length, day.title).toBeGreaterThanOrEqual(24);
    for (const picture of dailyArtwork) {
      expect(picture.alt.trim(), picture.path).toBeTruthy();
      expect(picture.path).toMatch(/^\/dharma-journey\/art\/[a-z0-9-]+\.jpg$/);
      const bytes = readFileSync(resolve('static', picture.path.slice(1)));
      const digest = createHash('sha256').update(bytes).digest('hex');
      expect(artwork.has(digest), picture.path).toBe(false);
      artwork.add(digest);
    }
  }
});

it('narrates canonical teachings from the Buddha’s teaching perspective rather than detached textbook or tour-guide phrasing', () => {
  const forbidden = [
    /\bthuyết rằng\b/iu,
    /\bkinh điển (kể|mô tả|cho biết|cổ giải thích)\b/iu,
    /\bbản kinh (kể|còn kể)\b/iu,
    /\btrong lời kể( của kinh)?\b/iu,
    /\btheo lời kể\b/iu,
    /\blời kể (dừng lâu hơn|trở về)\b/iu,
    /\btrước khi được kể đến với danh xưng\b/iu,
    /\bđược tả là nơi\b/iu,
    /\bhệ thống vũ trụ luận phật giáo\b/iu,
    /\btheo vũ trụ quan phật giáo\b/iu,
    /\bchúng ta (đặt chân tới|bước vào tầng trời|chạm tới đỉnh cao nhất|bước sang một bầu trời)\b/iu,
    /\btiếp tục hành trình đi lên cao hơn nữa\b/iu,
    /\bhành trình tìm hiểu vũ trụ quan phật giáo hôm nay đưa chúng ta\b/iu,
    /\bnguyên văn\b/iu,
    /\bbản (việt dịch|hán dịch|dịch nghĩa|dịch của|pāli|hán văn)\b/iu,
    /\blời dịch nghĩa\b/iu,
    /\b(hòa thượng|tỳ-khưu|sa-môn|dịch giả)\s+(thích|indacanda|quảng minh)\b/iu,
    /\b(bộ kinh|bài kinh|đoạn kinh|phẩm kinh)\s+(này\s+|ấy\s+)?(mở đầu|mở ra|ghi lại|ghi rõ|chép lại|chép rằng|kể lại|kể rằng|khép lại|thuật lại|nhắc đến|mô tả|miêu tả)\b/iu,
    /\bkinh\s+[\p{L}\s-]{1,35}\s+(mở đầu|mở ra|ghi lại|ghi rõ|chép lại|chép rằng|mô tả|miêu tả|thuật lại|nhắc đến|kể lại|kể rằng|đưa chúng ta)\b/iu,
    /\b(đến\s+)?phẩm\s+[\p{L}\s0-9-]{1,25}\s+của\s+bộ\s+kinh\b/iu,
    /\b(theo lời|như lời)\s+[\p{L}\s-]{0,30}(thuật lại|ghi lại|chép lại)\s+trong\s+kinh\b/iu,
    /\blời kể trong kinh\b/iu,
    /\bbên cạnh mạch kể của kinh\b/iu,
    /\bcâu chuyện trong kinh\b/iu,
    /\bcảnh tiếp theo (trở về|đưa ta|sẽ kể)\b/iu,
    /\bngười\s+(nghe|đọc|tụng|học|xem)\s+kinh\b/iu,
    /\b(việc|như|theo|trong|qua|ở|đầu|giữa|cuối|mạch)\s+(lời\s+|bản\s+|bộ\s+|bài\s+|trang\s+|đoạn\s+|phẩm\s+|quyển\s+|kể\s+của\s+)?kinh\b/iu,
    /\bkinh\s+(ghi|chép|kể|nói|dạy|nêu|thuật|mô\s+tả|miêu\s+tả|nhắc|gọi|ví|đặt|mở|khép|cho\s+biết|chỉ\s+rõ|khuyên|tường\s+thuật|trình\s+bày|điển|văn|tạng)\b/iu,
    /\b(trang|mạch|đoạn|bản|văn|quyển|chương|bộ|bài|câu|lời|phẩm)\s+kinh\b/iu,
    /\bKinh\s+(Hoa\s+Nghiêm|Pháp\s+Cú|Tứ\s+Thập|Bát\s+Đại|Viên\s+Giác|Duy\s*Ma|Duy-ma-cật|Lăng\s+Nghiêm|Đại\s+Bi|Phật\s+Đảnh|Dược\s+Sư|Vô\s+Lượng\s+Thọ|Quán\s+Vô\s+Lượng|A-di-đà|A\s+Di\s+Đà|Kim\s+Cang|Pháp\s+Hoa|Diệu\s+Pháp|Địa\s+Tạng|Đại\s+Bát|Bi\s+Hoa|Phạm\s+Võng|Tăng\s+Chi|Trung\s+Bộ|Trường\s+Bộ|Tương\s+Ưng|Tiểu\s+Bộ|Tập|Quá\s+Khứ|Thánh\s+Cầu|Chuyển\s+pháp\s+luân|Vô\s+Ngã|Khéo\s+Thuyết|Từ\s+Bi|Đại\s+Phương\s+Quảng)\b/iu,
    /\bLuật\s+tạng\b/iu,
    /\b(Pāli|Pali|Nikāya|Nikaya|A-hàm|Hán\s+tạng|Nguyên\s+thủy|Đại\s+thừa|bản\s+dịch|Việt\s+dịch|Hán\s+dịch|dịch\s+giả|Hòa\s+thượng\s+Thích)\b/iu,
    /\b(phẩm\s+(mở\s+đầu|đầu|cuối|tiếp\s+theo|Phổ\s+Môn|Thế\s+Chủ|Tựa|Phương\s+Tiện|Thí\s+Dụ|Tín\s+Giải|Dược\s+Thảo|Hóa\s+Thành|Ngũ\s+Bách|Như\s+Lai\s+Thọ\s+Lượng))|\bPhẩm\s+(Hoa|Lão|Tám)\b/iu,
    /\b(ngày\s+thứ\s+(mười|hai|ba|bốn|năm|sáu|bảy|tám|chín)[\p{L}\s]*mở\s+ra|câu\s+chuyện\s+hôm\s+nay|bài\s+học\s+hôm\s+nay|hành\s+trình\s+hôm\s+nay|chặng\s+hôm\s+nay|hôm\s+nay,?\s+(chúng\s+ta|ta\s+cùng)|chúng\s+ta\s+(bước\s+vào|cùng\s+ghé|cùng\s+theo|cùng\s+bước|hãy\s+cùng|gặp\s+lại)|ta\s+gặp\s+lại|người\s+đọc|độc\s+giả|thính\s+giả)\b/iu,
    /\b(thời\s+Ấn\s+Độ\s+cổ\s+đại|ở\s+Ấn\s+Độ\s+cổ\s+đại|nay\s+thuộc\s+(miền|bang|nước)|người\s+học\s+Phật\s+Việt\s+Nam|nhiều\s+người\s+mới\s+tìm\s+hiểu\s+Phật\s+pháp|trong\s+vũ\s+trụ\s+quan\s+Phật\s+giáo|trong\s+văn\s+học\s+Phật\s+giáo|trong\s+lịch\s+sử\s+Phật\s+giáo)\b/iu,
  ];
  const buddhaRe = /\b(Đức Phật|Thế Tôn|Như Lai|Thích Ca|Thích-ca|Thái tử|Tất Đạt Đa|Sa-môn Gotama)\b/gu;
  for (const day of course as JourneyLesson[]) {
    for (const rule of forbidden) {
      expect(day.title, `${day.key} day.title matched ${rule}`).not.toMatch(rule);
      expect(day.question, `${day.key} day.question matched ${rule}`).not.toMatch(rule);
    }
    const openingText = day.scenes[0]!.blocks
      .filter((b) => b.kind === 'p')
      .map((b) => b.text)
      .join(' ');
    expect(openingText, `${day.key} opening scene must center Śākyamuni Buddha`).toMatch(buddhaRe);

    const allProse = day.scenes
      .flatMap((s) => s.blocks)
      .filter((b) => b.kind === 'p')
      .map((b) => b.text)
      .join(' ');
    const buddhaMentions = allProse.match(buddhaRe)?.length ?? 0;
    expect(buddhaMentions, `${day.key} (${day.title}) must keep Śākyamuni Buddha central (>= 15 mentions)`).toBeGreaterThanOrEqual(15);

    for (const scene of day.scenes) {
      for (const rule of forbidden) {
        expect(scene.title, `${scene.id} title matched ${rule}`).not.toMatch(rule);
      }
      if (scene.frame) {
        for (const rule of forbidden) {
          expect(scene.frame, `${scene.id} frame matched ${rule}`).not.toMatch(rule);
        }
      }
      for (const block of scene.blocks) {
        if (block.kind === 'term') continue;
        const sample = block.kind === 'picture' ? (block.detail ?? '') : `${block.text} ${block.detail ?? ''}`;
        for (const rule of forbidden) {
          expect(sample, `${scene.id} matched ${rule}`).not.toMatch(rule);
        }
      }
    }
  }
});

it('orders major sutras chronologically (Hoa Nghiêm after Enlightenment; Phương Đẳng -> Bát-nhã -> Pháp Hoa -> Địa Tạng & Tạo Tượng Phật -> Đại Bát-Niết-Bàn)', () => {
  const keys = (course as JourneyLesson[]).map(day => day.key);
  expect(keys.indexOf('het-ngay-3')).toBe(5);
  expect(keys.indexOf('suy-ngam-pho-hien-thien-tai')).toBe(6);
  expect(keys.indexOf('suy-ngam-8')).toBe(7);

  expect(keys.slice(48, 70)).toEqual([
    'suy-ngam-13',
    'suy-ngam-kinh-vien-giac',
    'suy-ngam-dai-bi-phap-hoi',
    'suy-ngam-dai-bi-ngan-tay',
    'suy-ngam-ton-thang-thien-tru',
    'suy-ngam-duoc-su-doi-khat',
    'suy-ngam-phap-tang-xuat-gia',
    'suy-ngam-phap-tang-phat-nguyen',
    'suy-ngam-phap-tang-thanh-phat',
    'suy-ngam-a-di-da-chap-tri',
    'suy-ngam-kim-cang-an-tam',
    'suy-ngam-kim-cang-bon-tuong',
    'suy-ngam-kim-cang-ung-vo-so-tru',
    'suy-ngam-14',
    'suy-ngam-phap-hoa-that-du',
    'suy-ngam-12',
    'suy-ngam-tao-tuong',
    'suy-ngam-vuon-xoai-am-ba',
    'suy-ngam-15',
    'suy-ngam-dai-bat-niet-ban-phat-tanh',
    'suy-ngam-16',
    'ket',
  ]);
});

it('sources every glossary note (kind=term) from an authoritative Vietnamese Buddhist dictionary without nested parentheses', () => {
  const dictCitation = /\(Theo (Phật Quang Đại Từ Điển|Từ điển Phật học Huệ Quang|Từ điển Phật học Hán Việt)\)$/u;
  for (const day of course as JourneyLesson[]) {
    for (const scene of day.scenes) {
      for (const block of scene.blocks) {
        if (block.kind !== 'term') continue;
        const text = block.text.trim();
        const detail = (block.detail ?? '').trim();
        expect(text.length, `${scene.id} term title`).toBeGreaterThan(2);
        const words = detail.split(/\s+/u).filter(Boolean).length;
        expect(words, `${scene.id} (${text}) too short`).toBeGreaterThanOrEqual(20);
        expect(detail, `${scene.id} (${text}) missing dictionary source`).toMatch(dictCitation);
        expect(text, `${scene.id} nested parens in term title`).not.toMatch(/\([^()]*\(/u);
        expect(detail, `${scene.id} (${text}) nested parens in term detail`).not.toMatch(/\([^()]*\(/u);
      }
    }
  }
});

it('provides complete verbatim Vietnamese canonical scripture passages in evidence without fragments or raw foreign-only snippets', () => {
  const startsUpper = /^[“"«‘'–—\-\s]*\p{Lu}/u;
  const hasViDiacritic = /[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/iu;
  for (const day of course as JourneyLesson[]) {
    for (const scene of day.scenes) {
      const nonEmpty = scene.evidence.filter(ev => ev.quote.trim().length > 0);
      expect(nonEmpty.length, `${scene.id} missing non-empty evidence quote`).toBeGreaterThan(0);
      for (const ev of nonEmpty) {
        const q = ev.quote.trim();
        expect(q, `${scene.id} starts lowercase: ${q.slice(0, 40)}`).toMatch(startsUpper);
        expect(q, `${scene.id} missing Vietnamese text: ${q.slice(0, 40)}`).toMatch(hasViDiacritic);
        expect(q, `${scene.id} contains bell marker (C)`).not.toContain('(C)');
        const words = q.split(/\s+/u).filter(Boolean).length;
        const lines = q.split(/\r?\n/u).map(l => l.trim()).filter(Boolean);
        if (lines.length >= 4) {
          expect(words, `${scene.id} verse too short: ${q}`).toBeGreaterThanOrEqual(18);
        } else {
          expect(words, `${scene.id} prose quote too short (${words}w): ${q}`).toBeGreaterThanOrEqual(28);
        }
      }
    }
  }
});
