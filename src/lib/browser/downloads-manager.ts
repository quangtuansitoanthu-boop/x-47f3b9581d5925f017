import { deleteOfflineAlbum, getOfflineTracksForAlbum, listOfflineAlbums } from './offline-audio-database';
import { listOfflinePdfMetadata, removeOfflinePdf } from './offline-pdf-database';
import { cleanCompletedJourneyPacks, getCachedJourneyPackNumbers } from './dharma-journey-packs';
import { deleteDownloadedRemoteScripture, listDownloadedRemoteScriptures } from './remote-scriptures';
import { clearDownloadedEnglishPack, getDownloadedEnglishPackInfo } from './english-pack';
import { journeyPacks } from '$lib/domain/dharma-journey/client-catalog';

export type DownloadGroupId = 'audio' | 'pdf' | 'dharma-journey' | 'remote-scriptures' | 'english-pack';

export interface DownloadManagerItem {
  id: string;
  groupId: DownloadGroupId;
  title: string;
  subtitle?: string;
  bytes: number;
}

export interface DownloadManagerGroup {
  id: DownloadGroupId;
  items: DownloadManagerItem[];
  totalBytes: number;
}

export interface DownloadInventory {
  groups: DownloadManagerGroup[];
  totalBytes: number;
}

export function formatDownloadBytes(bytes: number, locale: string): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  const sep = locale === 'en' ? '.' : ',';
  if (safe < 1024) return `${Math.round(safe)} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1).replace('.', sep)} KB`;
  if (safe < 1024 * 1024 * 1024) return `${(safe / (1024 * 1024)).toFixed(1).replace('.', sep)} MB`;
  return `${(safe / (1024 * 1024 * 1024)).toFixed(2).replace('.', sep)} GB`;
}

/** Tổng hợp toàn bộ dữ liệu tải thêm On-Demand trên máy (0 request máy chủ). */
export async function loadDownloadInventory(principalId: string | null | undefined, locale: 'vi' | 'en'): Promise<DownloadInventory> {
  const [albums, pdfs, cachedPacks, remoteBooks, englishInfo] = await Promise.all([
    listOfflineAlbums().catch(() => []),
    listOfflinePdfMetadata(principalId).catch(() => []),
    getCachedJourneyPackNumbers().catch(() => new Set<number>()),
    listDownloadedRemoteScriptures(locale).catch(() => []),
    getDownloadedEnglishPackInfo().catch(() => ({ fileCount: 0, bytes: 0 })),
  ]);

  const audioItems: DownloadManagerItem[] = await Promise.all(albums.map(async (album) => {
    const directBytes = (album as { totalBytes?: number }).totalBytes;
    let bytes = typeof directBytes === 'number' && directBytes > 0 ? directBytes : 0;
    if (!bytes) {
      const tracks = await getOfflineTracksForAlbum(album.id).catch(() => []);
      bytes = tracks.reduce((sum, track) => sum + (track.blob?.size || 0), 0);
    }
    const trackCount = album.trackCount || album.trackUrls?.length || 0;
    return {
      id: String(album.id),
      groupId: 'audio',
      title: album.title,
      subtitle: trackCount > 0 ? (locale === 'en' ? `${trackCount} tracks` : `${trackCount} bài`) : undefined,
      bytes,
    };
  }));

  const pdfItems: DownloadManagerItem[] = pdfs.map((pdf) => ({
    id: pdf.documentId,
    groupId: 'pdf',
    title: pdf.title || pdf.documentId,
    bytes: pdf.sizeBytes || 0,
  }));

  const journeyItems: DownloadManagerItem[] = [...cachedPacks]
    .sort((a, b) => a - b)
    .map((packNum) => {
      const desc = journeyPacks.find((p) => p.pack === packNum);
      const from = desc?.fromChapter ?? (packNum * 2 - 1);
      const to = desc?.toChapter ?? packNum * 2;
      return {
        id: `pack-${packNum}`,
        groupId: 'dharma-journey',
        title: locale === 'en'
          ? `Pack ${String(packNum).padStart(2, '0')} (Chapters ${from}–${to})`
          : `Gói ${String(packNum).padStart(2, '0')} (Chương ${from}–${to})`,
        bytes: desc?.bytes ?? 0,
      };
    });

  const remoteItems: DownloadManagerItem[] = remoteBooks.map((book) => ({
    id: book.id,
    groupId: 'remote-scriptures',
    title: book.title,
    bytes: book.bytes,
  }));

  const englishItems: DownloadManagerItem[] = englishInfo.fileCount > 0
    ? [{
        id: 'english-pack',
        groupId: 'english-pack',
        title: locale === 'en' ? 'Offline English Scriptures Pack' : 'Gói kinh sách Tiếng Anh ngoại tuyến',
        subtitle: locale === 'en' ? `${englishInfo.fileCount} files` : `${englishInfo.fileCount} tệp`,
        bytes: englishInfo.bytes,
      }]
    : [];

  const rawGroups: DownloadManagerGroup[] = [
    { id: 'audio', items: audioItems, totalBytes: audioItems.reduce((s, i) => s + i.bytes, 0) },
    { id: 'pdf', items: pdfItems, totalBytes: pdfItems.reduce((s, i) => s + i.bytes, 0) },
    { id: 'dharma-journey', items: journeyItems, totalBytes: journeyItems.reduce((s, i) => s + i.bytes, 0) },
    { id: 'remote-scriptures', items: remoteItems, totalBytes: remoteItems.reduce((s, i) => s + i.bytes, 0) },
    { id: 'english-pack', items: englishItems, totalBytes: englishItems.reduce((s, i) => s + i.bytes, 0) },
  ];
  const allGroups = rawGroups.filter((group) => group.items.length > 0);

  return {
    groups: allGroups,
    totalBytes: allGroups.reduce((sum, group) => sum + group.totalBytes, 0),
  };
}

/** Xóa 1 mục tải về qua đúng owner lưu trữ, không ảnh hưởng dữ liệu cố định. */
export async function deleteDownloadItem(
  groupId: DownloadGroupId,
  itemId: string,
  principalId: string | null | undefined,
): Promise<void> {
  if (groupId === 'audio') {
    await deleteOfflineAlbum(itemId);
  } else if (groupId === 'pdf') {
    await removeOfflinePdf(principalId, itemId);
  } else if (groupId === 'dharma-journey') {
    const packNum = Number(itemId.replace(/^pack-/, ''));
    const cached = await getCachedJourneyPackNumbers().catch(() => new Set<number>());
    const keep = new Set<number>(cached);
    keep.add(1); // Chương 1 cố định luôn giữ an toàn
    keep.delete(packNum);
    await cleanCompletedJourneyPacks({ keepPackNumbers: keep });
  } else if (groupId === 'remote-scriptures') {
    await deleteDownloadedRemoteScripture(itemId);
  } else if (groupId === 'english-pack') {
    await clearDownloadedEnglishPack();
  }
}

/** Xóa trọn 1 nhóm dữ liệu tải về. */
export async function clearDownloadGroup(
  groupId: DownloadGroupId,
  inventory: DownloadInventory,
  principalId: string | null | undefined,
): Promise<void> {
  const group = inventory.groups.find((g) => g.id === groupId);
  if (!group) return;
  if (groupId === 'dharma-journey') {
    await cleanCompletedJourneyPacks({ keepPackNumbers: new Set<number>() });
    return;
  }
  if (groupId === 'english-pack') {
    await clearDownloadedEnglishPack();
    return;
  }
  for (const item of group.items) {
    await deleteDownloadItem(groupId, item.id, principalId);
  }
}

/** Xóa toàn bộ dữ liệu người dùng đã tải thêm trên thiết bị. */
export async function clearAllDownloads(
  inventory: DownloadInventory,
  principalId: string | null | undefined,
): Promise<void> {
  for (const group of inventory.groups) {
    await clearDownloadGroup(group.id, inventory, principalId);
  }
}
