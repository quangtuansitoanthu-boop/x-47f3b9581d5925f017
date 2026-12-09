export const DAY_MS = 24 * 60 * 60 * 1000;
export const FREE_OPEN_CHAPTER_COUNT = 2;

const JOURNEY_TESTER_BYPASS_EMAILS = new Set(['vangnguyenthikim4@gmail.com']);

export function canBypassJourneyWait(
  user: { role?: string | null; email?: string | null; journeyUnlockAll?: boolean | null } | null | undefined,
  verified: boolean,
): boolean {
  if (!verified || !user) return false;
  if (user.role === 'admin' || user.journeyUnlockAll === true) return true;
  const email = (user.email ?? '').trim().toLowerCase();
  return email.length > 0 && JOURNEY_TESTER_BYPASS_EMAILS.has(email);
}

export interface JourneyProgressSnapshot {
  place: string | null;
  started: boolean;
  reached: string[];
  openedDays: string[];
  completedAt: Record<string, number>;
}

export function serializeJourneyProgress(progress: JourneyProgress): JourneyProgressSnapshot {
  return {
    place: progress.place,
    started: progress.started,
    reached: [...progress.reached].sort(),
    openedDays: [...progress.openedDays].sort(),
    completedAt: Object.fromEntries(
      Object.entries(progress.completedAt).sort(([a], [b]) => a.localeCompare(b)),
    ),
  };
}

export function chapterSyncFingerprint(progress: JourneyProgress | JourneyProgressSnapshot): string {
  const opened = Array.isArray(progress.openedDays) ? [...progress.openedDays].sort() : [...progress.openedDays].sort();
  const completed = Object.entries(progress.completedAt)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}:${v}`);
  return JSON.stringify([opened, completed]);
}

export function mergeJourneyProgressSnapshots(
  base: JourneyProgressSnapshot,
  incoming: JourneyProgressSnapshot,
): { snapshot: JourneyProgressSnapshot; changed: boolean } {
  const reachedSet = new Set(base.reached);
  let changed = false;
  for (const id of incoming.reached) {
    if (!reachedSet.has(id)) {
      reachedSet.add(id);
      changed = true;
    }
  }
  const openedSet = new Set(base.openedDays);
  for (const id of incoming.openedDays) {
    if (!openedSet.has(id)) {
      openedSet.add(id);
      changed = true;
    }
  }
  const completedAt: Record<string, number> = { ...base.completedAt };
  for (const [key, rawAt] of Object.entries(incoming.completedAt)) {
    if (!Number.isFinite(rawAt) || rawAt < 0) continue;
    const prev = completedAt[key];
    if (prev === undefined || rawAt < prev) {
      completedAt[key] = rawAt;
      changed = true;
    }
  }
  const started = base.started || incoming.started || reachedSet.size > 0 || openedSet.size > 0 || Object.keys(completedAt).length > 0;
  if (started !== base.started) changed = true;
  const place = base.place ?? incoming.place ?? null;
  if (place !== base.place) changed = true;
  return {
    changed,
    snapshot: {
      place,
      started,
      reached: [...reachedSet].sort(),
      openedDays: [...openedSet].sort(),
      completedAt: Object.fromEntries(Object.entries(completedAt).sort(([a], [b]) => a.localeCompare(b))),
    },
  };
}

export interface JourneyDay {
  key: string;
  previousFirstScene?: string;
  scenes: readonly { id: string }[];
}

export interface JourneyProgress {
  place: string | null;
  started: boolean;
  reached: Set<string>;
  openedDays: Set<string>;
  completedAt: Record<string, number>;
}

export const formerBirthDay = 'suy-ngam-1';
export const journeyWelcome = 'gioi-thieu';
export const journeyContents = 'muc-luc';
export const journeyCompletion = 'vien-man';

interface InsertedDayBlock {
  readonly keys: readonly string[];
  readonly before: string;
}

const COSMOLOGY_BLOCK_KEYS = [
  'suy-ngam-vu-tru-nui-tu-di',
  'suy-ngam-tu-thien-vuong-dao-loi',
  'suy-ngam-bon-tang-troi-duc-gioi',
  'suy-ngam-sac-gioi-vo-sac-gioi',
  'suy-ngam-coi-nguoi-bon-chau',
  'suy-ngam-coi-a-tu-la',
  'suy-ngam-coi-suc-sinh',
  'suy-ngam-coi-nga-quy',
  'suy-ngam-coi-dia-nguc',
  'suy-ngam-do-hoa-long-cung',
  'suy-ngam-do-hoa-kim-si-dieu',
  'suy-ngam-thien-long-bat-bo',
] as const;

const INSERTED_BLOCKS: readonly InsertedDayBlock[] = [
  { keys: ['suy-ngam-pho-hien-thien-tai'], before: 'suy-ngam-8' },
  { keys: ['suy-ngam-tam-tu'], before: 'suy-ngam-bhaddiya' },
  {
    keys: ['suy-ngam-kinh-phap-cu', 'suy-ngam-tu-thap-nhi-chuong'],
    before: 'suy-ngam-forest-elephant',
  },
  { keys: COSMOLOGY_BLOCK_KEYS, before: 'suy-ngam-12' },
  { keys: COSMOLOGY_BLOCK_KEYS, before: 'suy-ngam-13' },
  { keys: ['suy-ngam-kinh-vien-giac'], before: 'suy-ngam-dai-bi-phap-hoi' },
  {
    keys: [
      'suy-ngam-kim-cang-an-tam',
      'suy-ngam-kim-cang-bon-tuong',
      'suy-ngam-kim-cang-ung-vo-so-tru',
    ],
    before: 'suy-ngam-14',
  },
  {
    keys: [
      'suy-ngam-phap-hoa-that-du',
      'suy-ngam-12',
      'suy-ngam-tao-tuong',
    ],
    before: 'suy-ngam-vuon-xoai-am-ba',
  },
  { keys: ['suy-ngam-dai-bat-niet-ban-phat-tanh'], before: 'suy-ngam-16' },
];

export function journeyAccess(course: readonly JourneyDay[], progress: JourneyProgress, now = Date.now(), adminReview = false) {
  const available = new Set<string>();
  let openDay = -1;
  let fallback = '';

  const preservedIndices = new Set<number>();
  if (!adminReview) {
    for (const block of INSERTED_BLOCKS) {
      const beforeIndex = course.findIndex(day => day.key === block.before);
      if (beforeIndex <= 0) continue;
      let startIndex = beforeIndex;
      while (startIndex > 0 && block.keys.includes(course[startIndex - 1].key)) {
        startIndex -= 1;
      }
      if (startIndex === beforeIndex) continue;
      const anchorKey = startIndex > 0 ? course[startIndex - 1].key : null;
      const anchorDone = anchorKey === null || progress.completedAt[anchorKey] !== undefined;
      if (!anchorDone) continue;
      const hadFollowingProgress = course.slice(beforeIndex).some(day =>
        !block.keys.includes(day.key)
        && (progress.openedDays.has(day.key) || progress.completedAt[day.key] !== undefined)
      );
      if (hadFollowingProgress) {
        for (let i = startIndex; i <= beforeIndex; i += 1) {
          preservedIndices.add(i);
        }
      }
    }
  }

  for (const [index, day] of course.entries()) {
    if (!adminReview && index >= FREE_OPEN_CHAPTER_COUNT && !preservedIndices.has(index)) {
      const previous = course[index - 1].key;
      const finished = progress.completedAt[previous];
      const alreadyOpen = progress.openedDays.has(day.key);
      if (finished === undefined || (!alreadyOpen && now - finished < DAY_MS)) break;
    }
    openDay = index;
    const completed = adminReview || progress.completedAt[day.key] !== undefined;
    const shouldAdvanceFallback = index === 0
      || adminReview
      || progress.completedAt[course[index - 1].key] !== undefined
      || progress.openedDays.has(day.key)
      || day.scenes.some(scene => progress.reached.has(scene.id));
    let lastReached = 0;
    // Nếu một cảnh mới được chèn trước vị trí đang đọc, vẫn cho phép quay lại cảnh ấy.
    if (!completed) day.scenes.forEach((scene, i) => { if (progress.reached.has(scene.id)) lastReached = i; });
    for (const [position, scene] of day.scenes.entries()) {
      if (completed || position <= lastReached) {
        available.add(scene.id);
        if (shouldAdvanceFallback) fallback = scene.id;
      }
    }
    if (completed) {
      available.add(day.key);
      if (shouldAdvanceFallback) fallback = day.key;
    }
  }
  const resumeId = progress.place && available.has(progress.place)
    ? progress.place : adminReview ? course[0]?.scenes[0]?.id ?? '' : fallback;
  const lastKey = course[course.length - 1]?.key;
  const completionAvailable = Boolean(lastKey && (adminReview || progress.completedAt[lastKey] !== undefined));
  return { available, resumeId, openDay, completionAvailable };
}

export function journeyEntry(requested: string, access: ReturnType<typeof journeyAccess>, started: boolean, firstScene: string) {
  if (requested === journeyWelcome || requested === journeyContents) return requested;
  if (requested === journeyCompletion && access.completionAvailable) return journeyCompletion;
  const id = access.available.has(requested) ? requested : access.resumeId;
  return id === firstScene && !started ? journeyWelcome : id;
}
