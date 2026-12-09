import data from './course.json';
import type { JourneyLesson } from './types';

export {
  DHARMA_JOURNEY_PACK_MAGIC,
  TOTAL_JOURNEY_PACKS,
  formatJourneyDayLabel,
  getPackNumberForChapter,
  getSceneMidArtIndex,
  parseJourneyPackHeader,
  type JourneyBlock,
  type JourneyLesson,
  type JourneyPackDescriptor,
  type JourneyPackHeader,
  type JourneyPackHeaderEntry,
  type JourneyScene,
  type JourneySkeletonDay,
} from './types';

export const journeyCourse = data as JourneyLesson[];
export const journeyOrder = journeyCourse.flatMap(day => [...day.scenes.map(scene => scene.id), day.key]);
export const journeyDayOf = new Map(journeyCourse.flatMap((day, index) =>
  [...day.scenes.map(scene => scene.id), day.key].map(id => [id, index] as const)
));
