import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listOfflineAlbums: vi.fn(),
  getOfflineTracksForAlbum: vi.fn(),
  deleteOfflineAlbum: vi.fn(),
  listOfflinePdfMetadata: vi.fn(),
  removeOfflinePdf: vi.fn(),
  getCachedJourneyPackNumbers: vi.fn(),
  cleanCompletedJourneyPacks: vi.fn(),
  listDownloadedRemoteScriptures: vi.fn(),
  deleteDownloadedRemoteScripture: vi.fn(),
  getDownloadedEnglishPackInfo: vi.fn(),
  clearDownloadedEnglishPack: vi.fn(),
}));

vi.mock('$lib/browser/offline-audio-database', () => ({
  listOfflineAlbums: mocks.listOfflineAlbums,
  getOfflineTracksForAlbum: mocks.getOfflineTracksForAlbum,
  deleteOfflineAlbum: mocks.deleteOfflineAlbum,
}));

vi.mock('$lib/browser/offline-pdf-database', () => ({
  listOfflinePdfMetadata: mocks.listOfflinePdfMetadata,
  removeOfflinePdf: mocks.removeOfflinePdf,
}));

vi.mock('$lib/browser/dharma-journey-packs', () => ({
  getCachedJourneyPackNumbers: mocks.getCachedJourneyPackNumbers,
  cleanCompletedJourneyPacks: mocks.cleanCompletedJourneyPacks,
}));

vi.mock('$lib/browser/remote-scriptures', () => ({
  listDownloadedRemoteScriptures: mocks.listDownloadedRemoteScriptures,
  deleteDownloadedRemoteScripture: mocks.deleteDownloadedRemoteScripture,
}));

vi.mock('$lib/browser/english-pack', () => ({
  getDownloadedEnglishPackInfo: mocks.getDownloadedEnglishPackInfo,
  clearDownloadedEnglishPack: mocks.clearDownloadedEnglishPack,
}));

import {
  clearAllDownloads,
  clearDownloadGroup,
  deleteDownloadItem,
  formatDownloadBytes,
  loadDownloadInventory,
} from '$lib/browser/downloads-manager';

describe('downloads-manager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listOfflineAlbums.mockResolvedValue([
      { id: 'alb-1', title: 'Kinh Địa Tạng Giảng Thuật', trackCount: 2, totalBytes: 2_000_000 },
    ]);
    mocks.getOfflineTracksForAlbum.mockResolvedValue([]);
    mocks.deleteOfflineAlbum.mockResolvedValue(undefined);
    mocks.listOfflinePdfMetadata.mockResolvedValue([
      { documentId: 'pdf-1', title: 'Kinh Pháp Hoa PDF', sizeBytes: 1_500_000 },
    ]);
    mocks.removeOfflinePdf.mockResolvedValue(undefined);
    mocks.getCachedJourneyPackNumbers.mockResolvedValue(new Set([2]));
    mocks.cleanCompletedJourneyPacks.mockResolvedValue({ removedPacks: 1, freedBytes: 14_000_000 });
    mocks.listDownloadedRemoteScriptures.mockResolvedValue([
      { id: 'su-menh-do-vong', title: 'Sứ Mệnh Độ Vong', bytes: 3_000_000 },
    ]);
    mocks.deleteDownloadedRemoteScripture.mockResolvedValue(undefined);
    mocks.getDownloadedEnglishPackInfo.mockResolvedValue({ fileCount: 12, bytes: 4_500_000 });
    mocks.clearDownloadedEnglishPack.mockResolvedValue(undefined);
  });

  it('aggregates only user-downloaded items across all 5 on-demand owners and sums totalBytes', async () => {
    const inventory = await loadDownloadInventory('user-1', 'vi');
    expect(inventory.groups.map((g) => g.id)).toEqual([
      'audio',
      'pdf',
      'dharma-journey',
      'remote-scriptures',
      'english-pack',
    ]);
    expect(inventory.totalBytes).toBeGreaterThan(20_000_000);
    expect(inventory.groups.find((g) => g.id === 'audio')?.items[0]).toMatchObject({
      id: 'alb-1',
      title: 'Kinh Địa Tạng Giảng Thuật',
      bytes: 2_000_000,
    });
    expect(inventory.groups.find((g) => g.id === 'pdf')?.items[0]).toMatchObject({
      id: 'pdf-1',
      title: 'Kinh Pháp Hoa PDF',
      bytes: 1_500_000,
    });
    expect(inventory.groups.find((g) => g.id === 'dharma-journey')?.items[0]?.id).toBe('pack-2');
    expect(inventory.groups.find((g) => g.id === 'remote-scriptures')?.items[0]?.id).toBe('su-menh-do-vong');
    expect(inventory.groups.find((g) => g.id === 'english-pack')?.items[0]?.bytes).toBe(4_500_000);
  });

  it('deletes single items through the matching owner without touching fixed bundled data', async () => {
    await deleteDownloadItem('audio', 'alb-1', 'user-1');
    expect(mocks.deleteOfflineAlbum).toHaveBeenCalledWith('alb-1');

    await deleteDownloadItem('pdf', 'pdf-1', 'user-1');
    expect(mocks.removeOfflinePdf).toHaveBeenCalledWith('user-1', 'pdf-1');

    await deleteDownloadItem('dharma-journey', 'pack-2', 'user-1');
    const keepArg = mocks.cleanCompletedJourneyPacks.mock.calls[0][0].keepPackNumbers as ReadonlySet<number>;
    expect(keepArg.has(2)).toBe(false);
    expect(keepArg.has(1)).toBe(true);

    await deleteDownloadItem('remote-scriptures', 'su-menh-do-vong', 'user-1');
    expect(mocks.deleteDownloadedRemoteScripture).toHaveBeenCalledWith('su-menh-do-vong');

    await deleteDownloadItem('english-pack', 'english-pack', 'user-1');
    expect(mocks.clearDownloadedEnglishPack).toHaveBeenCalledTimes(1);
  });

  it('clears a whole group and clears all downloaded groups cleanly', async () => {
    const inventory = await loadDownloadInventory('user-1', 'vi');
    await clearDownloadGroup('audio', inventory, 'user-1');
    expect(mocks.deleteOfflineAlbum).toHaveBeenCalledWith('alb-1');

    vi.clearAllMocks();
    await clearAllDownloads(inventory, 'user-1');
    expect(mocks.deleteOfflineAlbum).toHaveBeenCalledWith('alb-1');
    expect(mocks.removeOfflinePdf).toHaveBeenCalledWith('user-1', 'pdf-1');
    expect(mocks.cleanCompletedJourneyPacks).toHaveBeenCalledTimes(1);
    expect(mocks.deleteDownloadedRemoteScripture).toHaveBeenCalledWith('su-menh-do-vong');
    expect(mocks.clearDownloadedEnglishPack).toHaveBeenCalledTimes(1);
  });

  it('formats byte sizes cleanly for VI and EN locales', () => {
    expect(formatDownloadBytes(512, 'vi')).toBe('512 B');
    expect(formatDownloadBytes(1_572_864, 'en')).toBe('1.5 MB');
    expect(formatDownloadBytes(1_572_864, 'vi')).toBe('1,5 MB');
  });

  it('renders DownloadsManagerPanel with modalDialog confirmation and without listing protected fixed data', () => {
    const panel = readFileSync(resolve('src/lib/components/settings/DownloadsManagerPanel.svelte'), 'utf8');
    expect(panel).toContain('use:modalDialog');
    expect(panel).toContain('data-dialog-glass');
    expect(panel).not.toContain('Dữ liệu cố định');
    expect(panel).not.toContain('không thể xóa');
  });
});
