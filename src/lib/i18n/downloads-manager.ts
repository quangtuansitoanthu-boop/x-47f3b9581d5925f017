import type { DownloadGroupId } from '$lib/browser/downloads-manager';

export interface DownloadsManagerMessages {
  menuTitle: string;
  menuSub: string;
  pageTitle: string;
  pageSub: string;
  summaryLabel: string;
  summaryNote: string;
  clearAll: string;
  clearGroup: string;
  deleteItem: string;
  loading: string;
  loadError: string;
  retry: string;
  emptyTitle: string;
  emptyDesc: string;
  confirmTitle: string;
  confirmKeep: string;
  confirmDelete: string;
  confirmItem: (title: string, size: string) => string;
  confirmGroup: (title: string, size: string) => string;
  confirmAll: (size: string) => string;
  deletedNotice: string;
  deleteError: string;
  groupTitles: Record<DownloadGroupId, string>;
  itemCount: (count: number) => string;
}

export const downloadsManagerCopy: Record<'vi' | 'en', DownloadsManagerMessages> = {
  vi: {
    menuTitle: 'Quản lý tải về',
    menuSub: 'Xem dung lượng và xóa các file đã nghe/đọc xong',
    pageTitle: 'Quản lý tải về',
    pageSub: 'Giải phóng bộ nhớ từ các nội dung đã tải thêm',
    summaryLabel: 'Dữ liệu tải thêm trên thiết bị',
    summaryNote: 'Chỉ tính các file bạn chủ động tải thêm để nghe/đọc khi không có mạng. Xóa xong vẫn có thể tải lại bất cứ lúc nào.',
    clearAll: 'Xóa tất cả',
    clearGroup: 'Xóa nhóm',
    deleteItem: 'Xóa',
    loading: 'Đang kiểm tra dữ liệu đã tải…',
    loadError: 'Chưa đọc được danh sách dữ liệu tải về trên thiết bị.',
    retry: 'Thử lại',
    emptyTitle: 'Chưa có dữ liệu tải thêm nào',
    emptyDesc: 'Các pháp thoại, video, file PDF hoặc gói Tìm hiểu Phật pháp bạn tải về để nghe/đọc offline sẽ hiện ở đây.',
    confirmTitle: 'Xác nhận xóa dữ liệu tải về',
    confirmKeep: 'Giữ lại',
    confirmDelete: 'Xóa khỏi máy',
    confirmItem: (title, size) => `Xóa “${title}” (${size}) khỏi bộ nhớ thiết bị?`,
    confirmGroup: (title, size) => `Xóa toàn bộ nhóm “${title}” (${size}) khỏi bộ nhớ thiết bị?`,
    confirmAll: (size) => `Xóa toàn bộ ${size} dữ liệu đã tải thêm khỏi bộ nhớ thiết bị?`,
    deletedNotice: 'Đã xóa và giải phóng bộ nhớ.',
    deleteError: 'Chưa xóa được mục này. Vui lòng thử lại.',
    groupTitles: {
      audio: '🎧 Pháp thoại & Video đã tải',
      pdf: '📄 Sách PDF đã tải',
      'dharma-journey': '🪷 Tìm hiểu Phật pháp (Chương 2–70)',
      'remote-scriptures': '📚 Kinh sách tải thêm',
      'english-pack': '🌐 Gói Tiếng Anh ngoại tuyến',
    },
    itemCount: (count) => `${count} mục`,
  },
  en: {
    menuTitle: 'Manage downloads',
    menuSub: 'View storage and remove items you have finished',
    pageTitle: 'Manage downloads',
    pageSub: 'Free up space from on-demand downloaded content',
    summaryLabel: 'Downloaded data on this device',
    summaryNote: 'Only counts items you downloaded for offline listening or reading. You can download them again anytime.',
    clearAll: 'Delete all',
    clearGroup: 'Clear group',
    deleteItem: 'Delete',
    loading: 'Checking downloaded data…',
    loadError: 'Could not read downloaded items on this device.',
    retry: 'Retry',
    emptyTitle: 'No downloaded items yet',
    emptyDesc: 'Dharma talks, videos, PDF books, or Dharma Journey packs you download for offline use will appear here.',
    confirmTitle: 'Confirm delete download',
    confirmKeep: 'Keep',
    confirmDelete: 'Delete',
    confirmItem: (title, size) => `Delete “${title}” (${size}) from device storage?`,
    confirmGroup: (title, size) => `Delete all items in “${title}” (${size}) from device storage?`,
    confirmAll: (size) => `Delete all ${size} of downloaded content from device storage?`,
    deletedNotice: 'Removed and freed storage.',
    deleteError: 'Could not delete this item. Please try again.',
    groupTitles: {
      audio: '🎧 Downloaded Talks & Videos',
      pdf: '📄 Downloaded PDF Books',
      'dharma-journey': '🪷 Dharma Journey (Chapters 2–70)',
      'remote-scriptures': '📚 Downloaded Scriptures',
      'english-pack': '🌐 Offline English Pack',
    },
    itemCount: (count) => `${count} ${count === 1 ? 'item' : 'items'}`,
  },
};
