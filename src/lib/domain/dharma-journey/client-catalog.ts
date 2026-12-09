import raw from './bundled-client-course.json';
import type { JourneyLesson, JourneyPackDescriptor, JourneySkeletonDay } from './types';

interface BundledClientCoursePayload {
  version: 1;
  bundledArtFiles: string[];
  bundledAudioIds: string[];
  bundledBytes: number;
  chapter1: JourneyLesson;
  skeleton: JourneySkeletonDay[];
  packs: JourneyPackDescriptor[];
}

const payload = raw as BundledClientCoursePayload;

export const bundledChapter1: JourneyLesson = payload.chapter1;
export const journeySkeleton: readonly JourneySkeletonDay[] = payload.skeleton;
export const journeyPacks: readonly JourneyPackDescriptor[] = payload.packs;
export const BUNDLED_JOURNEY_BYTES: number = payload.bundledBytes;
export const BUNDLED_JOURNEY_ART_SET = new Set<string>(
  payload.bundledArtFiles.map((file) => `/dharma-journey/art/${file}`),
);
export const BUNDLED_JOURNEY_AUDIO_SET = new Set<string>(payload.bundledAudioIds);

export const journeyClientOrder: readonly string[] = journeySkeleton.flatMap((day) => [
  ...day.scenes.map((scene) => scene.id),
  day.key,
]);
export const journeyClientDayOf = new Map<string, number>(
  journeySkeleton.flatMap((day, index) => [
    ...day.scenes.map((scene) => [scene.id, index] as const),
    [day.key, index] as const,
  ]),
);

const packByNumber = new Map<number, JourneyPackDescriptor>(
  journeyPacks.map((pack) => [pack.pack, pack] as const),
);

export function getJourneyPackDescriptor(packNumber: number): JourneyPackDescriptor | undefined {
  return packByNumber.get(packNumber);
}
