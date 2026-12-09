import { TOTAL_JOURNEY_DAYS } from '$lib/domain/dharma-journey/constants';

const totalJourneyDays = TOTAL_JOURNEY_DAYS;

const vi = {
  beginner: 'Hướng dẫn tu tập cho người mới',
  dharmaJourney: 'Tìm hiểu Phật pháp cho người mới',
  dharmaJourneyDescription: `${totalJourneyDays} chương theo bước Đức Phật`,
  dharma: 'Bố thí pháp — Độ vong linh',
  study: 'Hướng dẫn tu học Phật pháp',
  reminder: 'Nhắc ngày Thập Trai & Tu tập',
  reflection: 'Quán chiếu việc thiện ác trong ngày', reflectionDescription: 'Nhìn lại bản thân, chia sẻ và cùng tùy hỷ việc thiện lành',
  mindfulCommunity: 'Cộng đồng', mindfulCommunityDescription: 'Cùng cầu nguyện, tùy hỷ công đức',
};

const en = {
  beginner: 'Practice guide for beginners',
  dharmaJourney: 'Buddhism for beginners',
  dharmaJourneyDescription: `${totalJourneyDays} chapters following the life of the Buddha`,
  dharma: 'Dharma giving — Helping departed spirits',
  study: 'Buddhist practice guide',
  reminder: 'Fasting alerts',
  reflection: 'Reflect on today’s good and unwholesome deeds', reflectionDescription: 'Reflect, share prayers and rejoice in good deeds',
  mindfulCommunity: 'Community', mindfulCommunityDescription: 'Share prayers and rejoice in merit',
};

export function getPracticeEntryCopy(isEn: boolean) {
  return isEn ? en : vi;
}
