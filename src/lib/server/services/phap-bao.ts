import type { CloudflareEnvLike } from '../cloudflare-context';
import { ServerInputError } from '../errors';

export interface PhapBaoItemRecord {
  id: string;
  loai: 'kinh' | 'phap_bao';
  tieu_de: string;
  mo_ta: string;
  anh_url: string;
  link_shopee: string;
  con_hang: number;
  so_thu_tu: number;
  created_at: string;
  updated_at: string;
}

export interface PhapBaoHistoryRecord {
  id: string;
  user_id: string;
  item_id: string | null;
  item_title: string;
  item_loai: string;
  danh_hieu: string;
  shopee_url: string;
  created_at: string;
}

export interface PhapBaoVisibilityState {
  enabled: boolean;
  updatedAt: string | null;
}

const PHAP_BAO_FEATURE_KEY = 'phap_bao';
const PHAP_BAO_VISIBILITY_TTL_MS = 30_000;
const phapBaoVisibilityCache = new WeakMap<object, { data: PhapBaoVisibilityState; expiresAt: number }>();
const phapBaoVisibilityPending = new WeakMap<object, Promise<PhapBaoVisibilityState>>();

export async function getPhapBaoVisibility(
  env: { DB?: { prepare: CloudflareEnvLike['DB']['prepare'] } | null } | null | undefined,
): Promise<PhapBaoVisibilityState> {
  const db = env?.DB;
  if (!db) return { enabled: true, updatedAt: null };
  const now = Date.now();
  const cached = phapBaoVisibilityCache.get(db);
  if (cached && now < cached.expiresAt) return cached.data;

  let pending = phapBaoVisibilityPending.get(db);
  if (!pending) {
    pending = (async () => {
      try {
        const row = await db.prepare(
          'SELECT enabled, updated_at FROM app_feature_flags WHERE feature_key = ?'
        ).bind(PHAP_BAO_FEATURE_KEY).first<{ enabled?: number; updated_at?: string | null }>();
        const data: PhapBaoVisibilityState = row
          ? { enabled: Number(row.enabled) !== 0, updatedAt: row.updated_at ? String(row.updated_at) : null }
          : { enabled: true, updatedAt: null };
        phapBaoVisibilityCache.set(db, { data, expiresAt: Date.now() + PHAP_BAO_VISIBILITY_TTL_MS });
        return data;
      } catch {
        // Fallback mặc định bật khi môi trường test/mock chưa chạy migration 0050.
        return { enabled: true, updatedAt: null };
      }
    })();
    phapBaoVisibilityPending.set(db, pending);
  }

  try {
    return await pending;
  } finally {
    if (phapBaoVisibilityPending.get(db) === pending) {
      phapBaoVisibilityPending.delete(db);
    }
  }
}

export async function setPhapBaoVisibility(
  env: CloudflareEnvLike,
  enabled: boolean,
  updatedBy: string | null,
): Promise<{ enabled: boolean; updatedAt: string }> {
  const normalized = Boolean(enabled);
  const now = new Date().toISOString();
  const runUpsert = () => env.DB.prepare(`
    INSERT INTO app_feature_flags (feature_key, enabled, updated_at, updated_by)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(feature_key) DO UPDATE SET
      enabled = excluded.enabled,
      updated_at = excluded.updated_at,
      updated_by = excluded.updated_by
  `).bind(PHAP_BAO_FEATURE_KEY, normalized ? 1 : 0, now, updatedBy).run();

  try {
    await runUpsert();
  } catch (error) {
    if (!/no such table:\s*app_feature_flags/i.test(String(error))) throw error;
    await env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS app_feature_flags (feature_key TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL DEFAULT (datetime('now')), updated_by TEXT)"
    ).bind().run();
    await runUpsert();
  }

  const data = { enabled: normalized, updatedAt: now };
  phapBaoVisibilityCache.set(env.DB, { data, expiresAt: Date.now() + PHAP_BAO_VISIBILITY_TTL_MS });
  return data;
}

export async function listPublicPhapBaoItems(env: CloudflareEnvLike): Promise<PhapBaoItemRecord[]> {
  const result = await env.DB.prepare(`
    SELECT id, loai, tieu_de, mo_ta, anh_url, link_shopee, con_hang, so_thu_tu, created_at, updated_at
    FROM phap_bao_items
    ORDER BY so_thu_tu ASC, created_at ASC
    LIMIT 200
  `).all<PhapBaoItemRecord>();
  return result.results ?? [];
}

function validateShopeeLink(raw: unknown): string {
  const linkShopee = String(raw ?? '').trim();
  if (!linkShopee || linkShopee.length > 2000) {
    throw new ServerInputError(400, 'invalid_shopee_link', 'Link Shopee không hợp lệ.');
  }
  try {
    const parsed = new URL(linkShopee);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('invalid-protocol');
    }
  } catch {
    throw new ServerInputError(400, 'invalid_shopee_link', 'Link Shopee không hợp lệ.');
  }
  return linkShopee;
}

export async function createPhapBaoItem(
  env: CloudflareEnvLike,
  input: {
    loai?: unknown;
    tieu_de?: unknown;
    mo_ta?: unknown;
    anh_url?: unknown;
    link_shopee?: unknown;
    con_hang?: unknown;
    so_thu_tu?: unknown;
  }
): Promise<PhapBaoItemRecord> {
  const loai = String(input.loai ?? '').trim();
  if (loai !== 'kinh' && loai !== 'phap_bao') {
    throw new ServerInputError(400, 'invalid_loai', 'Loại phải là "kinh" hoặc "phap_bao".');
  }

  const tieuDe = String(input.tieu_de ?? '').trim();
  if (!tieuDe || tieuDe.length > 255) {
    throw new ServerInputError(400, 'invalid_title', 'Tên kinh/pháp bảo không được để trống.');
  }

  const linkShopee = validateShopeeLink(input.link_shopee);

  const moTa = String(input.mo_ta ?? '').trim();
  const anhUrl = String(input.anh_url ?? '').trim();
  const conHang = input.con_hang === 0 || input.con_hang === false ? 0 : 1;
  const soThuTu = Number.isFinite(Number(input.so_thu_tu)) ? Number(input.so_thu_tu) : 0;

  const id = `pb_${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  await env.DB.prepare(`
    INSERT INTO phap_bao_items (id, loai, tieu_de, mo_ta, anh_url, link_shopee, con_hang, so_thu_tu, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(id, loai, tieuDe, moTa, anhUrl, linkShopee, conHang, soThuTu, now, now).run();

  return {
    id,
    loai: loai as 'kinh' | 'phap_bao',
    tieu_de: tieuDe,
    mo_ta: moTa,
    anh_url: anhUrl,
    link_shopee: linkShopee,
    con_hang: conHang,
    so_thu_tu: soThuTu,
    created_at: now,
    updated_at: now
  };
}

export async function updatePhapBaoItem(
  env: CloudflareEnvLike,
  id: string,
  input: {
    loai?: unknown;
    tieu_de?: unknown;
    mo_ta?: unknown;
    anh_url?: unknown;
    link_shopee?: unknown;
    con_hang?: unknown;
    so_thu_tu?: unknown;
  }
): Promise<PhapBaoItemRecord> {
  const existing = await env.DB.prepare('SELECT id FROM phap_bao_items WHERE id = ?').bind(id).first();
  if (!existing) {
    throw new ServerInputError(404, 'item_not_found', 'Không tìm thấy kinh/pháp bảo cần sửa.');
  }

  const loai = String(input.loai ?? '').trim();
  if (loai !== 'kinh' && loai !== 'phap_bao') {
    throw new ServerInputError(400, 'invalid_loai', 'Loại phải là "kinh" hoặc "phap_bao".');
  }

  const tieuDe = String(input.tieu_de ?? '').trim();
  if (!tieuDe || tieuDe.length > 255) {
    throw new ServerInputError(400, 'invalid_title', 'Tên kinh/pháp bảo không được để trống.');
  }

  const linkShopee = validateShopeeLink(input.link_shopee);

  const moTa = String(input.mo_ta ?? '').trim();
  const anhUrl = String(input.anh_url ?? '').trim();
  const conHang = input.con_hang === 0 || input.con_hang === false ? 0 : 1;
  const soThuTu = Number.isFinite(Number(input.so_thu_tu)) ? Number(input.so_thu_tu) : 0;
  const now = new Date().toISOString();

  await env.DB.prepare(`
    UPDATE phap_bao_items
    SET loai = ?, tieu_de = ?, mo_ta = ?, anh_url = ?, link_shopee = ?, con_hang = ?, so_thu_tu = ?, updated_at = ?
    WHERE id = ?
  `).bind(loai, tieuDe, moTa, anhUrl, linkShopee, conHang, soThuTu, now, id).run();

  return {
    id,
    loai: loai as 'kinh' | 'phap_bao',
    tieu_de: tieuDe,
    mo_ta: moTa,
    anh_url: anhUrl,
    link_shopee: linkShopee,
    con_hang: conHang,
    so_thu_tu: soThuTu,
    created_at: '',
    updated_at: now
  };
}

export async function deletePhapBaoItem(env: CloudflareEnvLike, id: string): Promise<void> {
  const result = await env.DB.prepare('DELETE FROM phap_bao_items WHERE id = ?').bind(id).run();
  if (result.meta?.changes === 0) {
    throw new ServerInputError(404, 'item_not_found', 'Không tìm thấy kinh/pháp bảo cần xóa.');
  }
}

export async function recordPhapBaoClaim(
  env: CloudflareEnvLike,
  userId: string,
  input: {
    itemId?: unknown;
    itemTitle?: unknown;
    itemLoai?: unknown;
    danhHieu?: unknown;
    shopeeUrl?: unknown;
  }
): Promise<PhapBaoHistoryRecord> {
  const itemId = typeof input.itemId === 'string' && input.itemId ? input.itemId : null;
  const itemTitle = String(input.itemTitle ?? 'Kinh / Pháp Bảo').trim().slice(0, 255);
  const itemLoai = String(input.itemLoai ?? 'kinh').trim().slice(0, 32);
  const danhHieu = String(input.danhHieu ?? 'NAM MÔ ĐỊA TẠNG BỒ TÁT').trim().slice(0, 255);
  const shopeeUrl = String(input.shopeeUrl ?? '').trim().slice(0, 2000);

  const id = `claim_${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  await env.DB.prepare(`
    INSERT INTO phap_bao_history (id, user_id, item_id, item_title, item_loai, danh_hieu, shopee_url, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(id, userId, itemId, itemTitle, itemLoai, danhHieu, shopeeUrl, now).run();

  return {
    id,
    user_id: userId,
    item_id: itemId,
    item_title: itemTitle,
    item_loai: itemLoai,
    danh_hieu: danhHieu,
    shopee_url: shopeeUrl,
    created_at: now
  };
}

export async function getUserPhapBaoHistory(
  env: CloudflareEnvLike,
  userId: string
): Promise<PhapBaoHistoryRecord[]> {
  const result = await env.DB.prepare(`
    SELECT id, user_id, item_id, item_title, item_loai, danh_hieu, shopee_url, created_at
    FROM phap_bao_history
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 100
  `).bind(userId).all<PhapBaoHistoryRecord>();

  return result.results ?? [];
}

export async function updateCampaignShopeeLink(
  env: CloudflareEnvLike,
  linkShopee: string
): Promise<{ linkShopee: string }> {
  let cleanLink = linkShopee.trim();
  if (!cleanLink || cleanLink.length > 2000) {
    throw new ServerInputError(400, 'invalid_shopee_link', 'Link Shopee không hợp lệ.');
  }

  // Tự động thêm https:// nếu người dùng dán link dạng shopee.vn/...
  if (!cleanLink.startsWith('http://') && !cleanLink.startsWith('https://')) {
    cleanLink = `https://${cleanLink}`;
  }

  // Basic URL format validation
  try {
    const url = new URL(cleanLink);
    if (!url.protocol.startsWith('http')) {
      throw new Error();
    }
  } catch {
    throw new ServerInputError(400, 'invalid_url', 'Đường dẫn không hợp lệ. Vui lòng nhập link Shopee đúng định dạng.');
  }

  const now = new Date().toISOString();
  const result = await env.DB.prepare(`
    UPDATE phap_bao_items
    SET link_shopee = ?, updated_at = ?
  `).bind(cleanLink, now).run();

  if ((result.meta?.changes ?? 0) === 0) {
    const id = `pb_${crypto.randomUUID()}`;
    await env.DB.prepare(`
      INSERT INTO phap_bao_items (id, loai, tieu_de, mo_ta, anh_url, link_shopee, con_hang, so_thu_tu, created_at, updated_at)
      VALUES (?, 'kinh', 'Ấn Phẩm Kinh & Pháp Bảo (Phí sàn 5.000đ · Quà tặng miễn phí)', '', '', ?, 1, 1, ?, ?)
    `).bind(id, cleanLink, now, now).run();
  }

  return { linkShopee: cleanLink };
}

