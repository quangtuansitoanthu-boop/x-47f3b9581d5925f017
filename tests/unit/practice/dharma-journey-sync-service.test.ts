import { describe, expect, it, vi } from 'vitest';
import type { CloudflareRequestContext } from '../../../src/lib/server/cloudflare-context';
import { ServerInputError } from '../../../src/lib/server/errors';
import { createDharmaJourneyProgressService } from '../../../src/lib/server/services/dharma-journey-progress';

function createMemoryDb() {
  const rows = new Map<string, Record<string, unknown>>();
  const runSpy = vi.fn();
  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async first<T>() {
              if (sql.includes('FROM dharma_journey_progress')) {
                const userId = String(args[0]);
                return (rows.get(userId) ?? null) as T | null;
              }
              return null;
            },
            async run() {
              runSpy(sql, args);
              if (sql.includes('INSERT INTO dharma_journey_progress')) {
                const [userId, place, started, reachedJson, openedDaysJson, completedAtJson, updatedAt] = args;
                rows.set(String(userId), {
                  user_id: String(userId),
                  place: place === null ? null : String(place),
                  started: Number(started),
                  reached_json: String(reachedJson),
                  opened_days_json: String(openedDaysJson),
                  completed_at_json: String(completedAtJson),
                  updated_at: String(updatedAt),
                });
              }
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };
  return { db, rows, runSpy };
}

function makeContext(db: unknown, appUserId: string | null = 'user-1'): CloudflareRequestContext {
  return {
    env: { DB: db } as CloudflareRequestContext['env'],
    principal: appUserId
      ? { appUserId, role: 'user', email: 'reader@example.com', displayName: 'Reader', avatarUrl: null }
      : null,
    requestId: 'req-1',
  } as unknown as CloudflareRequestContext;
}

describe('Dharma journey D1 progress sync service', () => {
  it('requires authentication for read and write', async () => {
    const { db } = createMemoryDb();
    const service = createDharmaJourneyProgressService(makeContext(db, null));
    await expect(service.read()).rejects.toBeInstanceOf(ServerInputError);
    await expect(service.write({ place: 'a1', started: true, reached: [], openedDays: [], completedAt: {} })).rejects.toBeInstanceOf(ServerInputError);
  });

  it('merges progress monotonically and skips redundant D1 writes when nothing changes', async () => {
    const { db, runSpy } = createMemoryDb();
    const service = createDharmaJourneyProgressService(makeContext(db, 'user-1'), {
      now: () => new Date('2026-12-08T10:00:00.000Z'),
    });

    const empty = await service.read();
    expect(empty).toEqual({
      place: null,
      started: false,
      reached: [],
      openedDays: [],
      completedAt: {},
      updatedAt: null,
    });

    const first = await service.write({
      place: 'a2',
      started: true,
      reached: ['a1', 'a2'],
      openedDays: ['pause-a'],
      completedAt: { 'pause-a': 500 },
    });
    expect(first.ok).toBe(true);
    expect(first.completedAt).toEqual({ 'pause-a': 500 });
    expect(runSpy).toHaveBeenCalledTimes(1);

    // Repeating same progress or older/larger timestamp must skip D1 write
    const redundant = await service.write({
      place: 'a2',
      started: true,
      reached: ['a1', 'a2'],
      openedDays: ['pause-a'],
      completedAt: { 'pause-a': 999 },
    });
    expect(redundant.ok).toBe(true);
    expect(redundant.completedAt).toEqual({ 'pause-a': 500 });
    expect(runSpy).toHaveBeenCalledTimes(1);

    // Adding a new chapter or earlier timestamp writes once
    const updated = await service.write({
      place: 'b1',
      started: true,
      reached: ['b1'],
      openedDays: ['pause-b'],
      completedAt: { 'pause-a': 300 },
    });
    expect(updated.completedAt).toEqual({ 'pause-a': 300 });
    expect(updated.openedDays).toEqual(['pause-a', 'pause-b']);
    expect(updated.reached).toEqual(['a1', 'a2', 'b1']);
    expect(runSpy).toHaveBeenCalledTimes(2);
  });

  it('rejects invalid or oversized payloads', async () => {
    const { db } = createMemoryDb();
    const service = createDharmaJourneyProgressService(makeContext(db, 'user-1'));
    await expect(service.write(null as unknown as Record<string, unknown>)).rejects.toBeInstanceOf(ServerInputError);
    await expect(service.write({ reached: Array.from({ length: 2000 }, (_, i) => `s-${i}`) })).rejects.toBeInstanceOf(ServerInputError);
  });
});
