import { describe, expect, it, vi } from 'vitest';

import { createManualPracticeLog, getPracticeStorage } from '../../../src/lib/browser/practice-storage';
import { createPrincipalStorage } from '../../../src/lib/browser/principal-storage';

class MemoryStorage implements Storage {
  #map = new Map<string, string>();

  get length() {
    return this.#map.size;
  }

  clear(): void {
    this.#map.clear();
  }

  getItem(key: string): string | null {
    return this.#map.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.#map.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.#map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.#map.set(key, value);
  }
}

describe('practice storage parity', () => {
  it('persists each changed rosary count immediately without rewriting unrelated preferences', () => {
    const memory = new MemoryStorage();
    const storage = getPracticeStorage(memory);
    const write = vi.spyOn(memory, 'setItem');
    const initial = storage.getPreferences();
    expect(storage.savePreferences({ rosaryCount: 1 })).toEqual({ ...initial, rosaryCount: 1 });
    expect(write).toHaveBeenCalledExactlyOnceWith('tt_rosary_count', '1');
    expect(getPracticeStorage(memory).getPreferences()).toEqual({ ...initial, rosaryCount: 1 });
    expect(memory.length).toBe(1);
    write.mockClear();
    storage.savePreferences({ rosaryCount: 1 });
    storage.savePreferences({});
    expect(write).not.toHaveBeenCalled();
    storage.savePreferences({ rosaryCount: 2 });
    expect(write).toHaveBeenCalledExactlyOnceWith('tt_rosary_count', '2');
  });

  it('keeps the legacy practice-background fallback when changing only the reading background', () => {
    const memory = new MemoryStorage();
    memory.setItem('tt_bg', 'gray');
    const storage = getPracticeStorage(memory);
    const updated = storage.savePreferences({ readBackground: 'white' });
    expect(updated).toMatchObject({ readBackground: 'white', practiceBackground: 'gray' });
    expect(getPracticeStorage(memory).getPreferences()).toEqual(updated);
    expect(memory.getItem('tt_practice_bg')).toBe('gray');
    expect(memory.length).toBe(2);
  });

  it('keeps partial preference changes in their principal namespace and preserves false and zero values', () => {
    const memory = new MemoryStorage();
    const a = getPracticeStorage(createPrincipalStorage(memory, 'a'));
    const b = getPracticeStorage(createPrincipalStorage(memory, 'b'));
    a.savePreferences({ rosaryCount: 108, rosarySoundEnabled: true, practiceBold: true, trackerOpen: true });
    b.savePreferences({ rosaryCount: 21, rosaryDirection: 'down' });
    const aNext = a.savePreferences({ rosaryCount: 0, rosarySoundEnabled: false, practiceBold: false, trackerOpen: false });
    expect(aNext).toMatchObject({ rosaryCount: 0, rosarySoundEnabled: false, practiceBold: false, trackerOpen: false });
    expect(getPracticeStorage(createPrincipalStorage(memory, 'a')).getPreferences()).toEqual(aNext);
    expect(b.getPreferences()).toMatchObject({ rosaryCount: 21, rosaryDirection: 'down' });
    expect(getPracticeStorage(memory).getPreferences().rosaryCount).toBe(0);
  });

  it('throws before acknowledging a rosary count when its durable write fails', () => {
    const memory = new MemoryStorage();
    const storage = getPracticeStorage(memory);
    storage.savePreferences({ rosaryCount: 7, fontSize: 18 });
    const before = storage.getPreferences();
    vi.spyOn(memory, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(() => storage.savePreferences({ rosaryCount: 8 })).toThrow('quota');
    expect(storage.getPreferences()).toEqual(before);
    expect(memory.getItem('tt_rosary_count')).toBe('7');
  });

  it('persists exact tt_* and ttr_* keys for prefs and logs', () => {
    const memory = new MemoryStorage();
    const storage = getPracticeStorage(memory);

    storage.savePreferences({
      fontSize: 18,
      practiceBackground: 'gray',
      practiceBold: true,
      readBackground: 'cream',
      rosaryCount: 108,
      rosaryDirection: 'down',
      rosarySoundEnabled: true,
      trackerOpen: true
    });

    storage.saveFabPosition({ x: 16, y: 32 });
    storage.saveLog(createManualPracticeLog({
      count: 2,
      date: '2026-07-31',
      note: 'Ghi tay',
      type: 'Khác'
    }));

    expect(memory.getItem('tt_fs')).toBe('18');
    expect(memory.getItem('tt_practice_bg')).toBe('gray');
    expect(memory.getItem('tt_practice_bold')).toBe('1');
    expect(memory.getItem('tt_bg')).toBe('cream');
    expect(memory.getItem('tt_rosary_count')).toBe('108');
    expect(memory.getItem('tt_rosary_dir')).toBe('down');
    expect(memory.getItem('tt_rosary_sound')).toBe('1');
    expect(memory.getItem('ttTrackerOpen')).toBe('1');
    expect(memory.getItem('ttr_fab_pos')).toContain('"x":16');
    expect(memory.getItem('tt_practice_logs_v1')).toContain('"type":"Khác"');
  });

  it('deletes logs without disturbing the exact stored array shape and tracks deleted tombstones', () => {
    const memory = new MemoryStorage();
    const storage = getPracticeStorage(memory);
    const created = createManualPracticeLog({
      id: 11,
      count: 1,
      date: '2026-07-31',
      note: '',
      type: 'Niệm danh hiệu'
    });
    storage.saveLog(created);
    const remaining = storage.deleteLog(11);

    expect(remaining).toEqual([]);
    expect(memory.getItem('tt_practice_logs_v1')).toBe('[]');
    expect(storage.getDeletedLogIds().has('11')).toBe(true);
  });

  it('ignores corrupted persisted FAB coordinates', () => {
    const memory = new MemoryStorage();
    memory.setItem('ttr_fab_pos', JSON.stringify({ x: 'left', y: null }));

    expect(getPracticeStorage(memory).getFabPosition()).toBeNull();
  });
});
