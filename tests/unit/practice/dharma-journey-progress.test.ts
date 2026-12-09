import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createJourneyStorage } from '../../../src/lib/browser/dharma-journey-storage';
import type { StorageLike } from '../../../src/lib/browser/storage-contract';
import {
  DAY_MS,
  FREE_OPEN_CHAPTER_COUNT,
  canBypassJourneyWait,
  chapterSyncFingerprint,
  journeyAccess,
  journeyCompletion,
  journeyEntry,
  journeyWelcome,
  mergeJourneyProgressSnapshots,
} from '../../../src/lib/domain/dharma-journey/progress';
import { dharmaJourneyUi } from '../../../src/lib/i18n/dharma-journey';
import { principalStorageKey } from '../../../src/lib/browser/principal-storage';

const course = [
  { key: 'pause-a', scenes: [{ id: 'a1' }, { id: 'a2' }] },
  { key: 'pause-b', scenes: [{ id: 'b1' }, { id: 'b2' }] },
  { key: 'end', scenes: [{ id: 'c1' }] },
] as const;

function memory(): StorageLike {
  const keys = new Map<string, string>();
  return {
    get length() { return keys.size; },
    getItem: key => keys.get(key) ?? null,
    key: i => [...keys.keys()][i] ?? null,
    setItem: (key, value) => { keys.set(key, value); },
  };
}

describe('Dharma journey local progress', () => {
  it('allows vangnguyenthikim4@gmail.com and verified admins to bypass 24h wait', () => {
    expect(canBypassJourneyWait({ role: 'user', email: 'vangnguyenthikim4@gmail.com' }, true)).toBe(true);
    expect(canBypassJourneyWait({ role: 'user', email: ' VangNguyenThiKim4@gmail.com ' }, true)).toBe(true);
    expect(canBypassJourneyWait({ role: 'user', email: 'vangnguyenthikim4@gmail.com' }, false)).toBe(false);
    expect(canBypassJourneyWait({ role: 'user', email: 'other@example.com' }, true)).toBe(false);
    expect(canBypassJourneyWait({ role: 'admin', email: 'other@example.com' }, true)).toBe(true);
    expect(canBypassJourneyWait({ role: 'user', email: 'any@example.com', journeyUnlockAll: true }, true)).toBe(true);
    expect(canBypassJourneyWait({ role: 'user', email: 'any@example.com', journeyUnlockAll: true }, false)).toBe(false);
    expect(canBypassJourneyWait({ role: 'user', email: 'any@example.com', journeyUnlockAll: false }, true)).toBe(false);
    expect(canBypassJourneyWait(null, true)).toBe(false);
  });

  it('merges remote snapshots monotonically using earliest completion timestamps and unions', () => {
    const base = {
      place: 'b2',
      started: true,
      reached: ['a1', 'a2', 'b1'],
      openedDays: ['pause-b'],
      completedAt: { 'pause-a': 500, 'pause-b': 900 },
    };
    const merged = mergeJourneyProgressSnapshots(base, {
      place: 'c1',
      started: true,
      reached: ['b1', 'b2', 'c1'],
      openedDays: ['pause-b', 'end'],
      completedAt: { 'pause-a': 300, 'pause-b': 1200 },
    });
    expect(merged.changed).toBe(true);
    expect(merged.snapshot.reached).toEqual(['a1', 'a2', 'b1', 'b2', 'c1']);
    expect(merged.snapshot.openedDays).toEqual(['end', 'pause-b']);
    expect(merged.snapshot.completedAt).toEqual({ 'pause-a': 300, 'pause-b': 900 });
    expect(chapterSyncFingerprint(merged.snapshot)).not.toBe(chapterSyncFingerprint(base));

    const noChange = mergeJourneyProgressSnapshots(merged.snapshot, {
      place: 'a1',
      started: false,
      reached: ['a1'],
      openedDays: ['pause-b'],
      completedAt: { 'pause-a': 999 },
    });
    expect(noChange.changed).toBe(false);
  });

  it('merges remote progress into local storage without erasing local progress', () => {
    const storage = memory();
    const local = createJourneyStorage(storage, 'u-1', course);
    local.advance('a1', 100);
    const { progress, localChanged } = local.mergeRemote({
      place: 'c1',
      started: true,
      reached: ['a2', 'b1', 'b2', 'c1'],
      openedDays: ['pause-b', 'end'],
      completedAt: { 'pause-a': 50, 'pause-b': 80 },
    }, 100 + DAY_MS);
    expect(localChanged).toBe(true);
    expect(progress.completedAt['pause-a']).toBe(50);
    expect(progress.completedAt['pause-b']).toBe(80);
    const access = journeyAccess(course, local.read(100 + DAY_MS), 100 + DAY_MS);
    expect(access.available.has('c1')).toBe(true);
    expect(access.available.has('b2')).toBe(true);
  });

  it('opens chapter 1 and chapter 2 without waiting 24h, then enforces 24h from chapter 2 to chapter 3', () => {
    expect(FREE_OPEN_CHAPTER_COUNT).toBe(2);
    const storage = memory();
    const first = createJourneyStorage(storage, null, course);
    const initialProgress = first.read(10);
    const initialAccess = journeyAccess(course, initialProgress, 10);
    expect(initialProgress.started).toBe(false);
    expect(initialAccess.resumeId).toBe('a1');
    expect(initialAccess.openDay).toBe(1);
    expect(initialAccess.available.has('a1')).toBe(true);
    expect(initialAccess.available.has('b1')).toBe(true);
    expect(initialAccess.available.has('c1')).toBe(false);

    expect(first.visit('a2', 10).place).toBeNull();
    expect(first.visit('pause-a', 10).completedAt['pause-a']).toBeUndefined();
    expect(first.advance('a2', 10).place).toBeNull();
    expect(first.advance('a1', 20).place).toBe('a2');
    expect(first.advance('a2', 200).completedAt['pause-a']).toBe(200);
    expect(first.advance('a2', 300).completedAt['pause-a']).toBe(200);
    // Chapter 2 opens immediately after finishing Chapter 1 without waiting 24h
    expect(first.advance('pause-a', 310).place).toBe('b1');
    expect(first.visit('b2', 315).place).toBe('b1');
    first.advance('b1', 320);
    first.advance('b2', 330);
    const reopened = createJourneyStorage(storage, null, course);
    expect(reopened.read(400).place).toBe('pause-b');
    reopened.visit('pause-b', 500);
    // Chapter 3 requires waiting a full 24h after completing Chapter 2
    expect(reopened.advance('pause-b', 329 + DAY_MS).place).toBe('pause-b');
    expect(reopened.advance('pause-b', 330 + DAY_MS).place).toBe('c1');
    expect(journeyAccess(course, reopened.read(11), 11).available.has('c1')).toBe(true);
    expect(reopened.advance('c1', 330 + DAY_MS + 1).place).toBe('end');
    expect(reopened.advance('end', 9 * DAY_MS).place).toBe('end');
  });

  it('preserves a previously visited opening scene when new material precedes it', () => {
    const storage = memory();
    const old = createJourneyStorage(storage, null, course);
    old.advance('a1', 1);
    old.advance('a2', 2);
    old.advance('pause-a', DAY_MS + 2);
    const expanded = [course[0], { ...course[1], previousFirstScene: 'b1',
      scenes: [{ id: 'new-opening' }, ...course[1].scenes] }, course[2]];
    const reader = createJourneyStorage(storage, null, expanded);
    expect(journeyAccess(expanded, reader.read(DAY_MS + 3)).resumeId).toBe('b1');
    reader.visit('new-opening', DAY_MS + 4);
    expect(reader.visit('b1', DAY_MS + 5).place).toBe('b1');
    expect(reader.visit('b2', DAY_MS + 6).place).toBe('b1');
  });

  it('keeps a reached scene across a second tab and uses the earliest simultaneous recap', () => {
    const storage = memory();
    const tabA = createJourneyStorage(storage, 'person-a', course);
    const tabB = createJourneyStorage(storage, 'person-a', course);
    tabA.advance('a1', 100);
    tabB.visit('a1', 105);
    expect(journeyAccess(course, tabA.read(110), 110).available.has('a2')).toBe(true);
    const write = storage.setItem;
    let interleaved = false;
    storage.setItem = (key, value) => {
      if (!interleaved && key.includes(':done:')) {
        interleaved = true;
        tabB.advance('a2', 199);
      }
      write(key, value);
    };
    tabA.advance('a2', 201);
    expect(tabA.read(205).completedAt['pause-a']).toBe(199);
    expect(tabA.advance('pause-a', 199 + DAY_MS).place).toBe('b1');
  });

  it('keeps guest and users separate and retires an old session owner', () => {
    const storage = memory();
    const a = createJourneyStorage(storage, 'u-a', course);
    a.advance('a1', 500);
    a.advance('a2', 500);
    const key = storage.key!(0);
    expect(a.matchesStorageKey(key)).toBe(true);
    const guest = createJourneyStorage(storage, null, course);
    const b = createJourneyStorage(storage, 'u-b', course);
    expect(b.matchesStorageKey(key)).toBe(false);
    expect(guest.read(700).place).toBeNull();
    expect(b.read(700).place).toBeNull();
    expect(a.read(700).place).toBe('pause-a');
    a.dispose();
    expect(() => a.advance('pause-a')).toThrow('disposed');
    expect(a.matchesStorageKey(null)).toBe(false);
  });

  it('surfaces storage failures and safely retries an interrupted completion', () => {
    const storage = memory();
    const owner = createJourneyStorage(storage, null, course);
    owner.advance('a1', 1);
    const write = storage.setItem;
    storage.setItem = (key, value) => {
      if (key.endsWith(':place')) throw new Error('quota');
      write(key, value);
    };
    expect(() => owner.advance('a2', 2)).toThrow('quota');
    storage.setItem = write;
    expect(owner.advance('a2', 500).completedAt['pause-a']).toBe(2);
    storage.getItem = () => { throw new Error('unavailable'); };
    expect(() => owner.read()).toThrow('unavailable');
  });

  it('ignores malformed completions and stale resume IDs without opening another day', () => {
    const storage = memory();
    const owner = createJourneyStorage(storage, null, course);
    owner.visit('a1', 50);
    const place = storage.key!(0)!;
    const prefix = place.slice(0, -'place'.length);
    storage.setItem(place, 'obsolete');
    storage.setItem(prefix + 'done:pause-b:NaN', '1');
    storage.setItem(prefix + 'done:pause-b:50', 'garbage');
    storage.setItem(prefix + 'open:end', '1');
    storage.setItem(prefix + 'scene:unknown', '1');
    const progress = owner.read(DAY_MS * 3);
    expect(progress.completedAt['pause-b']).toBeUndefined();
    expect(journeyAccess(course, progress, DAY_MS * 3).available.has('c1')).toBe(false);
    expect(journeyAccess(course, progress, DAY_MS * 3).resumeId).toBe('a1');
  });

  it('keeps unrestricted review bookmarks separate from study progress and account changes', () => {
    const storage = memory();
    const study = createJourneyStorage(storage, 'u-a', course);
    study.advance('a1', 10);
    const review = createJourneyStorage(storage, 'u-a', course, true);
    expect(journeyAccess(course, review.read(20), 20, true).resumeId).toBe('a1');
    expect(review.visit('pause-b', 20).place).toBe('pause-b');
    expect(review.advance('pause-b', 20).place).toBe('c1');
    const last = review.advance('c1', 20);
    expect(last.place).toBe('end');
    expect(Object.keys(last.completedAt)).toEqual([]);
    expect([...last.openedDays, ...last.reached]).toEqual([]);
    review.dispose();
    expect(() => review.visit('c1', 21)).toThrow('disposed');
    const resumed = createJourneyStorage(storage, 'u-a', course, true);
    expect(resumed.read(21).place).toBe('end');
    expect(study.read(21).place).toBe('a2');
    expect(study.visit('c1', 21).place).toBe('a2');
    expect(createJourneyStorage(storage, 'u-b', course, true).read().place).toBeNull();
    expect(createJourneyStorage(storage, null, course, true).visit('c1', 21).place).toBeNull();
  });

  it('starts at the introduction until the first scene is explicitly opened, including old automatic bookmarks', () => {
    const storage = memory();
    const prefix = principalStorageKey(null, 'tt_dharma_journey_v1:');
    const study = createJourneyStorage(storage, null, course);
    const entry = (id: string) => {
      const progress = study.read(100);
      return journeyEntry(id, journeyAccess(course, progress, 100), progress.started, 'a1');
    };
    for (const id of ['', 'a1', 'end']) expect(entry(id)).toBe(journeyWelcome);
    expect(storage.length).toBe(0);
    storage.setItem(prefix + 'place', 'a1');
    expect(entry('a1')).toBe(journeyWelcome);
    study.visit('a1', 100);
    expect(entry('')).toBe('a1');
    expect(entry(journeyWelcome)).toBe(journeyWelcome);
    expect(study.read().completedAt).toEqual({});

    const oldStorage = memory();
    oldStorage.setItem(prefix + 'place', 'a1');
    oldStorage.setItem(prefix + 'scene:a2', '1');
    const old = createJourneyStorage(oldStorage, null, course).read(100);
    expect(journeyEntry('', journeyAccess(course, old, 100), old.started, 'a1')).toBe('a1');

    const admin = createJourneyStorage(storage, 'admin', course, true).read(100);
    const unrestricted = journeyAccess(course, admin, 100, true);
    expect(journeyEntry('', unrestricted, admin.started, 'a1')).toBe(journeyWelcome);
    expect(journeyEntry('end', unrestricted, admin.started, 'a1')).toBe('end');
    expect(admin.started).toBe(false);
  });

  it('continues a completed former birth day into the palace scenes of the merged lesson', () => {
    const birth = { key: 'suy-ngam-1', scenes: [{ id: 'birth' }, { id: 'aunt' }] };
    const palace = { key: 'het-ngay-1', scenes: [{ id: 'learning-letters' }, { id: 'wedding' }] };
    const next = { key: 'journey', scenes: [{ id: 'leaving' }] };
    const day3 = { key: 'day-3', scenes: [{ id: 'd3' }] };
    const merged = [{ ...palace, scenes: [...birth.scenes, ...palace.scenes] }, next, day3];
    const storage = memory();
    const old = createJourneyStorage(storage, 'reader', [birth, palace, next, day3]);
    old.advance('birth', 1);
    old.advance('aunt', 2);
    const updated = createJourneyStorage(storage, 'reader', merged);
    const half = updated.read(3);
    expect(journeyAccess(merged, half, 3).resumeId).toBe('learning-letters');
    expect(journeyAccess(merged, half, 3).available).toEqual(new Set(['birth', 'aunt', 'learning-letters', 'leaving']));
    expect(half.completedAt[palace.key]).toBeUndefined();
    updated.advance('learning-letters', 4);
    updated.advance('wedding', 5);
    expect(updated.advance(palace.key, 6).place).toBe('leaving');
    updated.advance('leaving', 7);
    expect(updated.advance(next.key, 7 + DAY_MS - 1).place).toBe(next.key);
    expect(updated.advance(next.key, 7 + DAY_MS).place).toBe('d3');
  });

  it('retains an opened Bhaddiya lesson while leaving the inserted day available for study', () => {
    const day0 = { key: 'day-0', scenes: [{ id: 'zero' }] };
    const before = { key: 'before', scenes: [{ id: 'first' }] };
    const added = { key: 'suy-ngam-tam-tu', scenes: [{ id: 'kindness' }, { id: 'kindness-2' }] };
    const following = { key: 'suy-ngam-bhaddiya', scenes: [{ id: 'bhaddiya' }, { id: 'bhaddiya-2' }] };
    const oldCourse = [day0, before, following];
    const revised = [day0, before, added, following];
    const storage = memory();
    const old = createJourneyStorage(storage, null, oldCourse);
    old.advance('zero', 50);
    old.advance('day-0', 60);
    old.advance('first', 100);
    const updated = createJourneyStorage(storage, null, revised);
    expect(journeyAccess(revised, updated.read(101), 101).available.has('kindness')).toBe(false);
    expect(journeyAccess(revised, updated.read(DAY_MS + 100), DAY_MS + 100).available.has('bhaddiya')).toBe(false);
    old.advance('before', DAY_MS + 100);
    old.advance('bhaddiya', DAY_MS + 101);
    const resumed = updated.read(10);
    const access = journeyAccess(revised, resumed, 10);
    expect(access.resumeId).toBe('bhaddiya-2');
    expect(access.available.has('kindness')).toBe(true);
    expect(access.available.has('kindness-2')).toBe(false);
    expect(resumed.completedAt[added.key]).toBeUndefined();
    updated.advance('kindness', DAY_MS + 110);
    updated.advance('kindness-2', DAY_MS + 111);
    expect(updated.advance(added.key, DAY_MS + 112).place).toBe('bhaddiya');
  });

  it('preserves reader progress across multi-day inserted cosmology and sutra blocks', () => {
    const anchor = { key: 'suy-ngam-a-nan-hoi-ve-nhan-duyen', scenes: [{ id: 'anan-1' }] };
    const cosmo1 = { key: 'suy-ngam-vu-tru-nui-tu-di', scenes: [{ id: 'tudi-1' }] };
    const cosmo2 = { key: 'suy-ngam-tu-thien-vuong-dao-loi', scenes: [{ id: 'daoloi-1' }] };
    const existingNext = { key: 'suy-ngam-12', scenes: [{ id: 'diatang-1' }, { id: 'diatang-2' }] };
    const oldCourse = [anchor, existingNext];
    const expandedCourse = [anchor, cosmo1, cosmo2, existingNext];

    const storage = memory();
    const old = createJourneyStorage(storage, null, oldCourse);
    old.advance('anan-1', 100);
    old.advance('suy-ngam-a-nan-hoi-ve-nhan-duyen', DAY_MS + 100);
    old.advance('diatang-1', DAY_MS + 101);

    const updated = createJourneyStorage(storage, null, expandedCourse);
    const access = journeyAccess(expandedCourse, updated.read(DAY_MS + 120), DAY_MS + 120);
    expect(access.resumeId).toBe('diatang-2');
    expect(access.available.has('tudi-1')).toBe(true);
    expect(access.available.has('daoloi-1')).toBe(true);
    expect(access.available.has('diatang-2')).toBe(true);
  });

  it('preserves reader progress when Hoa Nghiêm, Viên Giác, Kim Cang, Địa Tạng, and Đại Bát-Niết-Bàn are ordered chronologically', () => {
    const enlight = { key: 'het-ngay-3', scenes: [{ id: 'thanh-dao' }] };
    const hoanghai = { key: 'suy-ngam-pho-hien-thien-tai', scenes: [{ id: 'phohien-01' }] };
    const deerPark = { key: 'suy-ngam-8', scenes: [{ id: 'vuon-nai' }, { id: 'four-truths' }] };
    const oldCourse = [enlight, deerPark];
    const reordered = [enlight, hoanghai, deerPark];

    const storage = memory();
    const old = createJourneyStorage(storage, null, oldCourse);
    old.advance('thanh-dao', 100);
    old.advance('het-ngay-3', DAY_MS + 100);
    old.advance('vuon-nai', DAY_MS + 101);

    const updated = createJourneyStorage(storage, null, reordered);
    const access = journeyAccess(reordered, updated.read(DAY_MS + 120), DAY_MS + 120);
    expect(access.resumeId).toBe('four-truths');
    expect(access.available.has('phohien-01')).toBe(true);
    expect(access.available.has('four-truths')).toBe(true);
  });

  it('locks the completion screen for non-admin accounts until the final day is completed, while allowing admin review immediately', () => {
    const storage = memory();
    const study = createJourneyStorage(storage, 'u-reader', course);
    const initialAccess = journeyAccess(course, study.read(10), 10, false);
    expect(initialAccess.completionAvailable).toBe(false);
    expect(journeyEntry(journeyCompletion, initialAccess, false, 'a1')).toBe(journeyWelcome);

    study.advance('a1', 20);
    study.advance('a2', 30);
    study.advance('pause-a', 30 + DAY_MS);
    study.advance('b1', 40 + DAY_MS);
    study.advance('b2', 50 + DAY_MS);
    study.advance('pause-b', 50 + 2 * DAY_MS);
    const beforeLastRecap = journeyAccess(course, study.read(60 + 2 * DAY_MS), 60 + 2 * DAY_MS, false);
    expect(beforeLastRecap.completionAvailable).toBe(false);
    expect(journeyEntry(journeyCompletion, beforeLastRecap, true, 'a1')).toBe('c1');

    study.advance('c1', 70 + 2 * DAY_MS);
    const afterLastRecap = journeyAccess(course, study.read(80 + 2 * DAY_MS), 80 + 2 * DAY_MS, false);
    expect(afterLastRecap.completionAvailable).toBe(true);
    expect(journeyEntry(journeyCompletion, afterLastRecap, true, 'a1')).toBe(journeyCompletion);

    const admin = createJourneyStorage(memory(), 'u-admin', course, true);
    const adminAccess = journeyAccess(course, admin.read(10), 10, true);
    expect(adminAccess.completionAvailable).toBe(true);
    expect(journeyEntry(journeyCompletion, adminAccess, false, 'a1')).toBe(journeyCompletion);
  });

  it('includes welcome and completion items in the TOC and honors >140 days of day-by-day perseverance in the conclusion', () => {
    const reader = readFileSync(
      resolve('src/lib/components/practice/dharma-journey/JourneyReader.svelte'),
      'utf8',
    );
    const indexBlockStart = reader.indexOf('view === indexId');
    const welcomeBtnPos = reader.indexOf('onclick={() => select(journeyWelcome)}', indexBlockStart);
    const loopPos = reader.indexOf('{#each journeySkeleton as day', indexBlockStart);
    const completionBtnPos = reader.indexOf('onclick={() => select(journeyCompletion)}', indexBlockStart);

    expect(indexBlockStart).toBeGreaterThan(0);
    expect(welcomeBtnPos).toBeGreaterThan(indexBlockStart);
    expect(loopPos).toBeGreaterThan(welcomeBtnPos);
    expect(completionBtnPos).toBeGreaterThan(loopPos);
    expect(reader).toContain('disabled={!access.completionAvailable}');

    expect(dharmaJourneyUi.vi.completionJourneyNote).toContain('140 ngày');
    expect(dharmaJourneyUi.vi.completionBlessing).toContain('140 ngày');
    expect(dharmaJourneyUi.vi.completionBlessing).toContain('lĩnh ngộ');
    expect(dharmaJourneyUi.vi.completionBlessing).toContain('bố thí');
    expect(dharmaJourneyUi.vi.completionBlessing).toContain('phóng sinh');
    expect(dharmaJourneyUi.vi.completionBlessing).toContain('ác nghiệp');
    expect(dharmaJourneyUi.vi.completionBlessing).toContain('vãng sinh về cõi thiện đạo');
    expect(dharmaJourneyUi.vi.completionBlessing).toContain('quả vị giải thoát');
    expect(dharmaJourneyUi.vi.completionBlessing).toContain('gia đình');
    expect(dharmaJourneyUi.vi.completionSignature).toBe('(Ngộ Quang Từ)');
    expect(dharmaJourneyUi.vi.completionImage).toBe('/images/le-phat/thich-ca-mau-ni-portrait.webp');
    expect(dharmaJourneyUi.en.completionImage).toBe('/images/le-phat/thich-ca-mau-ni-portrait.webp');
    expect(reader).toContain('journey-completion-art');
    expect(reader).toContain('width="720"');
    expect(reader).toContain('height="1080"');
    const journeyCss = readFileSync(resolve('src/lib/styles/dharma-journey.css'), 'utf8');
    const completionImgIdx = journeyCss.indexOf('.journey-completion-art img {');
    const completionImgBlock = journeyCss.slice(completionImgIdx, completionImgIdx + 300);
    expect(completionImgBlock).toContain('height: auto;');
    expect(completionImgBlock).toContain('aspect-ratio: 2 / 3;');
    expect(reader).toContain('markDharmaJourneyVisited');
    expect(reader).not.toContain('completionVowNote');
  });
});
