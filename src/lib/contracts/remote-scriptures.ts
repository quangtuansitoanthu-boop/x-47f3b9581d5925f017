export type RemoteScriptureLocale = 'vi' | 'en';

export interface RemoteScriptureEditionMeta {
  title: string;
  author: string;
  summary: string;
  chapterCount: number;
  coverKey: string;
}

export interface RemoteScriptureBook {
  id: string;
  displayTitleEn?: string;
  sha256: string;
  bytes: number;
  key: string;
  publishedAt: string;
  updatedAt: string;
  editions: { vi: RemoteScriptureEditionMeta; en?: RemoteScriptureEditionMeta };
}

export interface RemoteScriptureArticle {
  id: string;
  tieu_de: string;
  tom_tat: string;
  noi_dung: string;
  danh_muc: string;
  tags: string;
  tac_gia: string;
  anh_url: string;
  link_ngoai: string;
  noi_bat: number;
  ngay_dang: string;
  has_muc_luc: number;
  so_tap: number;
  trang_thai: string;
  tap_tieu_de: string[];
  created_at: string;
  updated_at: string;
  pdf_url: string;
}

export interface RemoteScriptureChapter {
  id: string | number;
  bai_viet_id: string;
  so_thu_tu: number;
  tieu_de: string;
  tom_tat: string;
  noi_dung: string;
  updated_at?: string;
}

export interface RemoteScriptureEdition {
  article: RemoteScriptureArticle;
  chapters: RemoteScriptureChapter[];
}

export interface RemoteScriptureAsset {
  key: string;
  contentType: 'image/webp';
  sha256: string;
  base64: string;
}

export interface RemoteScripturePack {
  schemaVersion: 1;
  id: string;
  editions: { vi: RemoteScriptureEdition; en?: RemoteScriptureEdition };
  assets: RemoteScriptureAsset[];
}

export interface RemoteScriptureProgress {
  receivedBytes: number;
  totalBytes: number;
  percent: number;
}

export interface RemoteScriptureCatalog {
  schemaVersion: 1;
  revision: string;
  updatedAt: string;
  books: RemoteScriptureBook[];
}
