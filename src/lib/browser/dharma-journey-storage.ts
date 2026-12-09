import {
  FREE_OPEN_CHAPTER_COUNT,
  formerBirthDay,
  journeyAccess,
  type JourneyDay,
  type JourneyProgress,
  type JourneyProgressSnapshot,
} from '../domain/dharma-journey/progress';
import { principalStorageKey } from './principal-storage';
import type { StorageLike } from './storage-contract';

export function createJourneyStorage(storage: StorageLike, principal: string | null, course: readonly JourneyDay[], adminReview = false) {
  const review = adminReview && Boolean(principal);
  const prefix = principalStorageKey(principal, review ? 'tt_dharma_journey_review_v1:' : 'tt_dharma_journey_v1:');
  const placeKey = prefix + 'place';
  const startedKey = prefix + 'started';
  const dayKeys = new Set(course.map(day => day.key));
  const order = course.flatMap(day => [...day.scenes.map(scene => scene.id), day.key]);
  const sceneKeys = new Set(order.filter(id => !dayKeys.has(id)));
  const mergedBirthDay = course[0]?.key === 'het-ngay-1' && !dayKeys.has(formerBirthDay);
  let active = true;
  let cached: { place: string | null; startedRaw: string | null; length: number; progress: JourneyProgress; lastOpenDay: number } | null = null;
  const cloneProgress = (src: JourneyProgress): JourneyProgress => ({
    place: src.place,
    started: src.started,
    reached: new Set(src.reached),
    openedDays: new Set(src.openedDays),
    completedAt: Object.assign(Object.create(null), src.completedAt),
  });
  const onExternalStorage = (event: StorageEvent) => {
    if (!event.key || event.key.startsWith(prefix)) cached = null;
  };
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', onExternalStorage);
  }

  function read(now = Date.now()): JourneyProgress {
    if (!active) throw new Error('journey_storage_disposed');
    const place = storage.getItem(placeKey);
    const startedRaw = storage.getItem(startedKey);
    const total = storage.length;
    if (!review && cached && cached.place === place && cached.startedRaw === startedRaw && cached.length === total) {
      const { openDay } = journeyAccess(course, cached.progress, now);
      if (openDay <= cached.lastOpenDay) return cloneProgress(cached.progress);
    }
    // Bản cũ tự ghi cảnh đầu chỉ bằng việc mở trang. Chỉ chứng cứ đã đọc tiếp mới thay nút bắt đầu.
    const started = startedRaw === '1' || (place !== null && place !== order[0] && (dayKeys.has(place) || sceneKeys.has(place)));
    const progress: JourneyProgress = { place, started, reached: new Set(), openedDays: new Set(), completedAt: Object.create(null) };
    if (review) return progress;
    if (total === undefined || !storage.key) throw new Error('journey_storage_unavailable');

    // Mỗi mốc có khóa riêng để thao tác ở hai tab không ghi đè cả tiến độ của nhau.
    for (let i = 0; i < total; i++) {
      const key = storage.key(i);
      if (!key?.startsWith(prefix) || key === placeKey) continue;
      const [kind, id, time, extra] = key.slice(prefix.length).split(':');
      if (extra !== undefined || storage.getItem(key) !== '1') continue;
      if (kind === 'scene' && time === undefined && sceneKeys.has(id)) progress.reached.add(id);
      if (kind === 'open' && time === undefined && dayKeys.has(id)) progress.openedDays.add(id);
      if (kind === 'done' && time && /^\d{1,15}$/.test(time)) {
        if (mergedBirthDay && id === formerBirthDay) {
          // Lời kết ngày đản sinh cũ nay nối ngay với cảnh đầu của những năm trong cung.
          progress.reached.add('learning-letters');
          if (place === formerBirthDay) progress.place = 'learning-letters';
        }
        if (!dayKeys.has(id)) continue;
        const at = Number(time);
        progress.completedAt[id] = Math.min(progress.completedAt[id] ?? at, at);
      }
    }
    // Giữ các ngày đã mở nếu thiết bị đổi giờ hoặc người đọc quay về ngày cũ.
    const { openDay } = journeyAccess(course, progress, now);
    for (let i = 1; i <= openDay; i++) {
      const day = course[i];
      const id = day.key;
      const opening = day.scenes[0].id;
      const shouldPersistOpen = i >= FREE_OPEN_CHAPTER_COUNT
        || progress.completedAt[course[i - 1].key] !== undefined
        || progress.openedDays.has(id);
      if (!shouldPersistOpen) continue;
      // Bản cũ tự mở cảnh đầu và chỉ lưu dấu mở ngày. Nếu cảnh ấy đã dịch
      // xuống, giữ cả nó lẫn phần dẫn mới cho tất cả người từng mở ngày này.
      if (day.previousFirstScene && !progress.reached.has(opening)) {
        if (progress.openedDays.has(id)) {
          storage.setItem(prefix + 'scene:' + day.previousFirstScene, '1');
          progress.reached.add(day.previousFirstScene);
        }
        storage.setItem(prefix + 'scene:' + opening, '1');
        progress.reached.add(opening);
      }
      if (!progress.openedDays.has(id)) {
        storage.setItem(prefix + 'open:' + id, '1');
        progress.openedDays.add(id);
      }
    }
    progress.started ||= progress.reached.size > 0 || openDay >= FREE_OPEN_CHAPTER_COUNT || Object.keys(progress.completedAt).length > 0;
    cached = { place: storage.getItem(placeKey), startedRaw: storage.getItem(startedKey), length: storage.length ?? total, progress: cloneProgress(progress), lastOpenDay: openDay };
    return progress;
  }

  function savePlace(progress: JourneyProgress, id: string) {
    if (progress.place !== id) storage.setItem(placeKey, id);
    if (id === order[0] && storage.getItem(startedKey) !== '1') storage.setItem(startedKey, '1');
    progress.place = id;
    progress.started = true;
    cached = null;
    return progress;
  }

  return {
    read,
    dispose() {
      active = false;
      cached = null;
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('storage', onExternalStorage);
      }
    },
    matchesStorageKey(key: string | null) { return active && (key === null || key.startsWith(prefix)); },
    visit(id: string, now = Date.now()) {
      const progress = read(now);
      if (!journeyAccess(course, progress, now, review).available.has(id)) return progress;
      return savePlace(progress, id);
    },
    advance(fromId: string, now = Date.now()) {
      const progress = read(now);
      const { available } = journeyAccess(course, progress, now, review);
      if (!available.has(fromId)) return progress;
      const next = order[order.indexOf(fromId) + 1];
      if (!next || (dayKeys.has(fromId) && !available.has(next))) return progress;
      if (review) return savePlace(progress, next);

      if (dayKeys.has(next) && progress.completedAt[next] === undefined) {
        // Hai tab có thể cùng đến cuối bài. Lưu riêng từng mốc để luôn lấy lần đầu.
        storage.setItem(prefix + 'done:' + next + ':' + now, '1');
        progress.completedAt[next] = now;
      } else if (!available.has(next)) {
        storage.setItem(prefix + 'scene:' + next, '1');
        progress.reached.add(next);
      }
      return savePlace(progress, next);
    },
    mergeRemote(remote: JourneyProgressSnapshot, now = Date.now()) {
      const progress = read(now);
      if (review) return { progress, localChanged: false };
      let localChanged = false;
      for (const id of remote.reached) {
        if (sceneKeys.has(id) && !progress.reached.has(id)) {
          storage.setItem(prefix + 'scene:' + id, '1');
          progress.reached.add(id);
          localChanged = true;
        }
      }
      for (const id of remote.openedDays) {
        if (dayKeys.has(id) && !progress.openedDays.has(id)) {
          storage.setItem(prefix + 'open:' + id, '1');
          progress.openedDays.add(id);
          localChanged = true;
        }
      }
      for (const [id, rawAt] of Object.entries(remote.completedAt)) {
        if (!dayKeys.has(id) || !Number.isFinite(rawAt) || rawAt < 0) continue;
        const at = Math.floor(rawAt);
        const prev = progress.completedAt[id];
        if (prev === undefined || at < prev) {
          storage.setItem(prefix + 'done:' + id + ':' + at, '1');
          progress.completedAt[id] = at;
          localChanged = true;
        }
      }
      if (!progress.place && remote.place && (dayKeys.has(remote.place) || sceneKeys.has(remote.place))) {
        storage.setItem(prefix + 'place', remote.place);
        progress.place = remote.place;
        localChanged = true;
      }
      if (!progress.started && remote.started) {
        storage.setItem(startedKey, '1');
        progress.started = true;
        localChanged = true;
      }
      if (localChanged) cached = null;
      return { progress: read(now), localChanged };
    },
  };
}
