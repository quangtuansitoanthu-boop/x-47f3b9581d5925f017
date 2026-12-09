import {
  mergeJourneyProgressSnapshots,
  type JourneyProgressSnapshot,
} from '../../domain/dharma-journey/progress';
import type { CloudflareRequestContext } from '../cloudflare-context';
import { ServerInputError } from '../errors';

interface DharmaJourneyProgressRow {
  user_id: string;
  place: string | null;
  started: number;
  reached_json: string;
  opened_days_json: string;
  completed_at_json: string;
  updated_at: string;
}

export interface DharmaJourneyProgressResponse extends JourneyProgressSnapshot {
  updatedAt: string | null;
}

const MAX_KEYS = 1000;
const MAX_KEY_LENGTH = 120;

const EMPTY_SNAPSHOT: JourneyProgressSnapshot = {
  place: null,
  started: false,
  reached: [],
  openedDays: [],
  completedAt: {},
};

function sanitizeKeyList(value: unknown): string[] {
  if (!Array.isArray(value)) throw invalid();
  if (value.length > MAX_KEYS) throw new ServerInputError(413, 'journey_progress_too_large', 'Tiến độ vượt quá giới hạn.');
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string' || !item || item.length > MAX_KEY_LENGTH) throw invalid();
    seen.add(item);
  }
  return [...seen].sort();
}

function sanitizeCompletedAt(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > MAX_KEYS) throw new ServerInputError(413, 'journey_progress_too_large', 'Tiến độ vượt quá giới hạn.');
  const out: Record<string, number> = {};
  for (const [key, rawAt] of entries) {
    if (!key || key.length > MAX_KEY_LENGTH) throw invalid();
    if (typeof rawAt !== 'number' || !Number.isFinite(rawAt) || rawAt < 0 || rawAt > 9e14) throw invalid();
    out[key] = Math.floor(rawAt);
  }
  return out;
}

function normalizeSnapshot(raw: unknown): JourneyProgressSnapshot {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw invalid();
  const input = raw as Record<string, unknown>;
  const allowed = new Set(['place', 'started', 'reached', 'openedDays', 'completedAt']);
  if (Object.keys(input).some((k) => !allowed.has(k))) throw invalid();
  const place = input.place === undefined || input.place === null
    ? null
    : typeof input.place === 'string' && input.place.length <= MAX_KEY_LENGTH
      ? input.place
      : (() => { throw invalid(); })();
  const started = input.started === undefined ? false : Boolean(input.started);
  const reached = input.reached === undefined ? [] : sanitizeKeyList(input.reached);
  const openedDays = input.openedDays === undefined ? [] : sanitizeKeyList(input.openedDays);
  const completedAt = input.completedAt === undefined ? {} : sanitizeCompletedAt(input.completedAt);
  return { place, started, reached, openedDays, completedAt };
}

function parseRow(row: DharmaJourneyProgressRow | null): DharmaJourneyProgressResponse {
  if (!row) return { ...EMPTY_SNAPSHOT, reached: [], openedDays: [], completedAt: {}, updatedAt: null };
  try {
    return {
      place: row.place ?? null,
      started: Number(row.started || 0) === 1,
      reached: sanitizeKeyList(JSON.parse(row.reached_json || '[]')),
      openedDays: sanitizeKeyList(JSON.parse(row.opened_days_json || '[]')),
      completedAt: sanitizeCompletedAt(JSON.parse(row.completed_at_json || '{}')),
      updatedAt: row.updated_at || null,
    };
  } catch {
    return { ...EMPTY_SNAPSHOT, reached: [], openedDays: [], completedAt: {}, updatedAt: row.updated_at || null };
  }
}

function invalid(): ServerInputError {
  return new ServerInputError(400, 'invalid_journey_progress', 'Dữ liệu tiến độ không hợp lệ.');
}

export function createDharmaJourneyProgressService(
  context: CloudflareRequestContext,
  dependencies: { now?: () => Date } = {},
) {
  const now = dependencies.now ?? (() => new Date());

  function owner(): string {
    const id = context.principal?.appUserId;
    if (!id) throw new ServerInputError(401, 'authentication_required', 'Cần đăng nhập.');
    return id;
  }

  async function readRow(userId: string): Promise<DharmaJourneyProgressRow | null> {
    return context.env.DB.prepare(
      `SELECT user_id, place, started, reached_json, opened_days_json, completed_at_json, updated_at
       FROM dharma_journey_progress WHERE user_id = ?`,
    ).bind(userId).first<DharmaJourneyProgressRow>();
  }

  return {
    async read(): Promise<DharmaJourneyProgressResponse> {
      const id = owner();
      return parseRow(await readRow(id));
    },

    async write(raw: unknown): Promise<{ ok: true } & DharmaJourneyProgressResponse> {
      const id = owner();
      const incoming = normalizeSnapshot(raw);
      const existingRow = await readRow(id);
      const existing = parseRow(existingRow);
      const { snapshot, changed } = mergeJourneyProgressSnapshots(existing, incoming);
      if (existingRow && !changed) {
        return { ok: true, ...existing };
      }
      const updatedAt = now().toISOString();
      await context.env.DB.prepare(
        `INSERT INTO dharma_journey_progress (user_id, place, started, reached_json, opened_days_json, completed_at_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           place = excluded.place,
           started = excluded.started,
           reached_json = excluded.reached_json,
           opened_days_json = excluded.opened_days_json,
           completed_at_json = excluded.completed_at_json,
           updated_at = excluded.updated_at`,
      ).bind(
        id,
        snapshot.place,
        snapshot.started ? 1 : 0,
        JSON.stringify(snapshot.reached),
        JSON.stringify(snapshot.openedDays),
        JSON.stringify(snapshot.completedAt),
        updatedAt,
      ).run();
      return { ok: true, ...snapshot, updatedAt };
    },
  };
}
