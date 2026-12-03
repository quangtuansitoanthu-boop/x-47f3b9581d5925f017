import { describe, expect, it } from 'vitest';
import {
  localizeCampaignDescription,
  localizeCampaignTitle,
  localizeLeaderboardMetricDescription,
  localizePracticeCampaign,
} from '$lib/i18n/practice-campaigns';
import { mindfulReactionTemplateText } from '$lib/i18n/mindful-community-copy';
import { MINDFUL_REACTION_TEMPLATES } from '$lib/contracts/mindful-community';

const LIVE_CAMPAIGNS = [
  {
    id: '8bf2167e-4719-434b-8cb4-4abdf8932218',
    title: 'NIỆM 10 TRIỆU BIẾN THẦN CHÚ DIỆT ĐỊNH NGHIỆP CHÂN NGÔN',
    description: 'Niệm 10 triệu biến Om Pra mani dani soa ha để tiêu nghiệp',
  },
  {
    id: '7246dcde-7d06-4c50-9e17-0668471c614f',
    title: 'LẠY 1 TRIỆU LẠY NGÀI ĐỊA TẠNG BỒ TÁT',
    description: 'Cùng nhau lễ lạy Địa Tạng Bồ Tát để cầu tiêu trừ nghiệp chướng',
  },
  {
    id: '1e4cc5f4-602b-4186-b878-1f2b46d4a80e',
    title: 'CHÉP 1 TRIỆU DANH HIỆU PHẬT A DI ĐÀ',
    description: 'Cùng nhau chép 1 TRIỆU DANH HIỆU PHẬT A DI ĐÀ HỒI HƯỚNG CHO CHÚNG SINH',
  },
  {
    id: 'e58f806c-89f7-48f9-b51e-e4f382391760',
    title: 'CÙNG NHAU TRÌ NIỆM 1 TRIỆU BIẾN CHÚ LĂNG NGHIÊM CẦU PHẬT PHÁP TRỤ THẾ LÂU DÀI',
    description:
      'Cùng nhau trì chú Lăng Nghiêm để bảo hộ thân tâm cũng như bảo hộ thế giới, giữ Phật pháp trụ thế lâu dài, quý vị vào phần tu tập/nghi thức trì chú lăng nghiêm để thực hiện',
  },
  {
    id: 'b81b06b1-9193-429b-83ff-b9edb3cef466',
    title: 'NIỆM 10 TRIỆU DANH HIỆU PHẬT A DI ĐÀ',
    description:
      'Cùng nhau niệm danh hiệu Phật A Di Đà để cầu bản thân và chúng sinh hữu duyên cùng nhau vãng sinh  cõi Tây Phương Cực Lạc của Phật A Di Đà',
  },
  {
    id: '4a4849cf-efbe-448f-ab43-7b80e63bc9b2',
    title: 'CHÉP 1 TRIỆU DANH HIỆU ĐỊA TẠNG BỒ TÁT',
    description: 'Cùng nhau chép danh hiệu Địa Tạng Bồ Tát để hồi hướng cho pháp giới và chúng sinh',
  },
  {
    id: 'a2c90446-db50-4834-8291-d8ed497fbbe6',
    title: 'NIỆM 10 TRIỆU DANH HIỆU ĐỊA TẠNG BỒ TÁT',
    description:
      'Cùng nhau niệm 10 triệu danh hiệu Địa Tạng Vương Bồ Tát để hồi hướng cho thế giới và chúng sinh, các bạn vào phần giả lập tràng hạt để thực hiện ạ',
  },
  {
    id: '49851afe-c4aa-48c1-9eae-7866ac1b5d15',
    title: 'TU TẬP BÁO ĐÁP ĐỊA TẠNG BỒ TÁT BẰNG CÁCH TỤNG 1080 BIẾN KINH ĐỊA TẠNG',
    description: 'Cùng phát nguyện tụng 10.800 biến kinh địa tạng',
  },
];

describe('practice campaigns & community English localization', () => {
  it('translates all 8 live campaigns in English and uses canonical Sanskrit IAST', () => {
    for (const campaign of LIVE_CAMPAIGNS) {
      const en = localizePracticeCampaign(campaign, true);
      expect(en.title).not.toBe(campaign.title);
      expect(en.description).not.toBe(campaign.description);
      expect(en.title).not.toMatch(/[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/iu);

      const vi = localizePracticeCampaign(campaign, false);
      expect(vi).toEqual(campaign);
    }

    expect(localizeCampaignTitle(LIVE_CAMPAIGNS[0].title, true, LIVE_CAMPAIGNS[0].id)).toBe(
      'CHANT 10 MILLION RECITATIONS OF THE MANTRA FOR ERADICATING FIXED KARMA',
    );
    expect(localizeCampaignDescription(LIVE_CAMPAIGNS[0].description, true, LIVE_CAMPAIGNS[0].id)).toContain(
      'Oṃ pramardane svāhā',
    );
    expect(localizeCampaignTitle(LIVE_CAMPAIGNS[3].title, true, LIVE_CAMPAIGNS[3].id)).toContain('ŚŪRAṄGAMA MANTRA');
  });

  it('handles generic Vietnamese campaign title patterns gracefully in English', () => {
    const generic = localizeCampaignTitle('NIỆM 5 TRIỆU DANH HIỆU QUÁN THẾ ÂM BỒ TÁT', true);
    expect(generic).toContain('5 MILLION');
    expect(generic).toContain('AVALOKITESHVARA BODHISATTVA');
  });

  it('translates leaderboard 30-day metric description in English and keeps Vietnamese intact', () => {
    const viDesc =
      'Xếp theo số biến công phu hợp lệ trong 30 ngày; số phiên, thời lượng và số ngày hoạt động dùng để phân hạng khi bằng nhau.';
    expect(localizeLeaderboardMetricDescription(viDesc, true)).toBe(
      'Ranked by verified practice counts over 30 days; sessions, duration, and active days break ties.',
    );
    expect(localizeLeaderboardMetricDescription(viDesc, false)).toBe(viDesc);
  });

  it('translates all 5 mindful reaction templates in English and preserves Vietnamese text when isEn is false', () => {
    const allTemplates = [...MINDFUL_REACTION_TEMPLATES.repentance, ...MINDFUL_REACTION_TEMPLATES.good_deed];
    for (const template of allTemplates) {
      const enText = mindfulReactionTemplateText(template.id, template.text, true);
      expect(enText).not.toBe(template.text);
      expect(enText).not.toMatch(/[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/iu);
      expect(mindfulReactionTemplateText(template.id, template.text, false)).toBe(template.text);
    }
  });
});
