/**
 * English display localization for community practice campaigns & leaderboard metric.
 * Display-only: canonical Vietnamese titles/IDs remain untouched for API mutations & logs.
 */

const CAMPAIGN_EN_BY_ID: Record<string, { title: string; description: string }> = {
  '8bf2167e-4719-434b-8cb4-4abdf8932218': {
    title: 'CHANT 10 MILLION RECITATIONS OF THE MANTRA FOR ERADICATING FIXED KARMA',
    description: 'Chant 10 million recitations of Oṃ pramardane svāhā to eradicate karmic obstacles.',
  },
  '7246dcde-7d06-4c50-9e17-0668471c614f': {
    title: 'BOW 1 MILLION PROSTRATIONS TO KSITIGARBHA BODHISATTVA',
    description: 'Practice prostrations together to Ksitigarbha Bodhisattva to eradicate karmic obstacles.',
  },
  '1e4cc5f4-602b-4186-b878-1f2b46d4a80e': {
    title: 'TRANSCRIBE 1 MILLION NAMES OF AMITABHA BUDDHA',
    description: 'Transcribe 1 million names of Amitabha Buddha together and dedicate the merit to all sentient beings.',
  },
  'e58f806c-89f7-48f9-b51e-e4f382391760': {
    title: 'CHANT 1 MILLION RECITATIONS OF THE ŚŪRAṄGAMA MANTRA FOR THE LONG ENDURANCE OF THE BUDDHA DHARMA',
    description:
      'Chant the Śūraṅgama Mantra together to protect body, mind, and the world, and pray for the long endurance of the Buddha Dharma (go to Practice → Śūraṅgama Mantra Chanting Ritual to practice).',
  },
  'b81b06b1-9193-429b-83ff-b9edb3cef466': {
    title: 'RECITE 10 MILLION NAMES OF AMITABHA BUDDHA',
    description:
      'Recite the name of Amitabha Buddha together, aspiring for oneself and all beings with karmic affinity to be reborn in the Western Pure Land of Ultimate Bliss.',
  },
  '4a4849cf-efbe-448f-ab43-7b80e63bc9b2': {
    title: 'TRANSCRIBE 1 MILLION NAMES OF KSITIGARBHA BODHISATTVA',
    description:
      'Transcribe the name of Ksitigarbha Bodhisattva together and dedicate the merit to the Dharma Realm and all sentient beings.',
  },
  'a2c90446-db50-4834-8291-d8ed497fbbe6': {
    title: 'RECITE 10 MILLION NAMES OF KSITIGARBHA BODHISATTVA',
    description:
      'Recite 10 million names of Ksitigarbha Bodhisattva together to dedicate the merit to the world and all sentient beings (use the Digital Prayer Beads tool to practice).',
  },
  '49851afe-c4aa-48c1-9eae-7866ac1b5d15': {
    title: 'REPAY THE KINDNESS OF KSITIGARBHA BODHISATTVA BY CHANTING 1,080 RECITATIONS OF THE KSITIGARBHA SUTRA',
    description: 'Vow together to chant 10,800 recitations of the Ksitigarbha Sutra.',
  },
};

const CAMPAIGN_BY_NORMALIZED_TITLE = new Map<string, { title: string; description: string }>([
  ['niệm 10 triệu biến thần chú diệt định nghiệp chân ngôn', CAMPAIGN_EN_BY_ID['8bf2167e-4719-434b-8cb4-4abdf8932218']],
  ['lạy 1 triệu lạy ngài địa tạng bồ tát', CAMPAIGN_EN_BY_ID['7246dcde-7d06-4c50-9e17-0668471c614f']],
  ['chép 1 triệu danh hiệu phật a di đà', CAMPAIGN_EN_BY_ID['1e4cc5f4-602b-4186-b878-1f2b46d4a80e']],
  [
    'cùng nhau trì niệm 1 triệu biến chú lăng nghiêm cầu phật pháp trụ thế lâu dài',
    CAMPAIGN_EN_BY_ID['e58f806c-89f7-48f9-b51e-e4f382391760'],
  ],
  ['niệm 10 triệu danh hiệu phật a di đà', CAMPAIGN_EN_BY_ID['b81b06b1-9193-429b-83ff-b9edb3cef466']],
  ['chép 1 triệu danh hiệu địa tạng bồ tát', CAMPAIGN_EN_BY_ID['4a4849cf-efbe-448f-ab43-7b80e63bc9b2']],
  ['niệm 10 triệu danh hiệu địa tạng bồ tát', CAMPAIGN_EN_BY_ID['a2c90446-db50-4834-8291-d8ed497fbbe6']],
  [
    'tu tập báo đáp địa tạng bồ tát bằng cách tụng 1080 biến kinh địa tạng',
    CAMPAIGN_EN_BY_ID['49851afe-c4aa-48c1-9eae-7866ac1b5d15'],
  ],
]);

const GENERIC_PHRASE_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bphật a di đà\b/giu, 'AMITABHA BUDDHA'],
  [/\bđịa tạng(?: vương)? bồ tát\b/giu, 'KSITIGARBHA BODHISATTVA'],
  [/\bquán thế âm bồ tát\b/giu, 'AVALOKITESHVARA BODHISATTVA'],
  [/\bdược sư(?: lưu ly quang vương)? phật\b/giu, 'MEDICINE BUDDHA'],
  [/\bthích ca mâu ni phật\b/giu, 'SHAKYAMUNI BUDDHA'],
  [/\bchú lăng nghiêm\b/giu, 'ŚŪRAṄGAMA MANTRA'],
  [/\bdiệt định nghiệp chân ngôn\b/giu, 'MANTRA FOR ERADICATING FIXED KARMA'],
  [/\bkinh địa tạng\b/giu, 'KSITIGARBHA SUTRA'],
  [/\bkinh pháp hoa\b/giu, 'LOTUS SUTRA'],
  [/\bkinh dược sư\b/giu, 'MEDICINE BUDDHA SUTRA'],
  [/\bdanh hiệu\b/giu, 'NAMES OF'],
  [/\bthần chú\b/giu, 'MANTRA'],
  [/\bcùng nhau\b/giu, 'TOGETHER'],
  [/\btrì niệm\b/giu, 'CHANT'],
  [/\bniệm\b/giu, 'RECITE'],
  [/\bchép\b/giu, 'TRANSCRIBE'],
  [/\blạy\b/giu, 'PROSTRATIONS TO'],
  [/\btụng\b/giu, 'CHANT'],
  [/\btriệu\b/giu, 'MILLION'],
  [/\bnghìn\b/giu, 'THOUSAND'],
  [/\bbiến\b/giu, 'RECITATIONS OF'],
  [/\bngài\b/giu, ''],
];

function translateGenericTitle(title: string): string {
  let next = title.trim();
  for (const [pattern, replacement] of GENERIC_PHRASE_REPLACEMENTS) {
    next = next.replace(pattern, replacement);
  }
  return next.replace(/\s+/gu, ' ').trim().toLocaleUpperCase('en-US');
}

export function localizeCampaignTitle(title: string, isEn: boolean, id?: string): string {
  if (!isEn) return title;
  if (id && CAMPAIGN_EN_BY_ID[id]) return CAMPAIGN_EN_BY_ID[id].title;
  const normalized = title.trim().replace(/\s+/gu, ' ').toLocaleLowerCase('vi');
  const exact = CAMPAIGN_BY_NORMALIZED_TITLE.get(normalized);
  if (exact) return exact.title;
  return translateGenericTitle(title);
}

export function localizeCampaignDescription(
  description: string | null | undefined,
  isEn: boolean,
  id?: string,
): string {
  const raw = description ?? '';
  if (!isEn || !raw.trim()) return raw;
  if (id && CAMPAIGN_EN_BY_ID[id]) return CAMPAIGN_EN_BY_ID[id].description;
  const normalized = raw.trim().replace(/\s+/gu, ' ').toLocaleLowerCase('vi');
  for (const entry of Object.values(CAMPAIGN_EN_BY_ID)) {
    void entry;
  }
  if (normalized.includes('om pra mani dani soa ha')) {
    return CAMPAIGN_EN_BY_ID['8bf2167e-4719-434b-8cb4-4abdf8932218'].description;
  }
  return raw;
}

export function localizePracticeCampaign<T extends { id: string; title: string; description?: string | null }>(
  campaign: T,
  isEn: boolean,
): T {
  if (!isEn) return campaign;
  return {
    ...campaign,
    title: localizeCampaignTitle(campaign.title, true, campaign.id),
    description: localizeCampaignDescription(campaign.description, true, campaign.id),
  };
}

const LEADERBOARD_METRIC_DESC_EN: Record<string, string> = {
  'Xếp theo số biến công phu hợp lệ trong 30 ngày; số phiên, thời lượng và số ngày hoạt động dùng để phân hạng khi bằng nhau.':
    'Ranked by verified practice counts over 30 days; sessions, duration, and active days break ties.',
};

export function localizeLeaderboardMetricDescription(description: string, isEn: boolean): string {
  if (!isEn) return description;
  return LEADERBOARD_METRIC_DESC_EN[description.trim()] ?? description;
}
