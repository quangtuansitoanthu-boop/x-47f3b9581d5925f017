import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CloudflareEnvLike } from '../../src/lib/server/cloudflare-context';
import { getPhapBaoVisibility, setPhapBaoVisibility } from '../../src/lib/server/services/phap-bao';
import { phapBaoFeature, resetPhapBaoFeatureFlagForTest, syncPhapBaoFeatureFlag } from '../../src/lib/stores/feature-flags.svelte';

function createMockDb(initialRow?: { enabled: number; updated_at: string } | null, failSelect = false) {
  let stored: { enabled: number; updated_at: string; updated_by: string | null } | null = initialRow
    ? { ...initialRow, updated_by: null }
    : null;
  let selectCalls = 0;

  const db = {
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async first<T>() {
              if (sql.includes('SELECT enabled, updated_at FROM app_feature_flags')) {
                selectCalls += 1;
                if (failSelect) throw new Error('no such table: app_feature_flags');
                return (stored ? { enabled: stored.enabled, updated_at: stored.updated_at } : null) as T;
              }
              return null as T;
            },
            async run() {
              if (sql.includes('INSERT INTO app_feature_flags')) {
                stored = {
                  enabled: Number(args[1]),
                  updated_at: String(args[2]),
                  updated_by: args[3] ? String(args[3]) : null,
                };
              }
              return { success: true, meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };

  return {
    env: { DB: db } as unknown as CloudflareEnvLike,
    getSelectCalls: () => selectCalls,
    getStored: () => stored,
  };
}

describe('Phap Bao global visibility service & feature store', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetPhapBaoFeatureFlagForTest(true);
  });

  it('defaults to enabled when table is not migrated yet or row is missing', async () => {
    const missingTable = createMockDb(null, true);
    expect(await getPhapBaoVisibility(missingTable.env)).toEqual({ enabled: true, updatedAt: null });

    const emptyTable = createMockDb(null, false);
    expect(await getPhapBaoVisibility(emptyTable.env)).toEqual({ enabled: true, updatedAt: null });
  });

  it('caches visibility reads per DB instance and updates cache immediately on admin write', async () => {
    const mock = createMockDb({ enabled: 1, updated_at: '2026-12-04T09:00:00.000Z' });
    const first = await getPhapBaoVisibility(mock.env);
    expect(first).toEqual({ enabled: true, updatedAt: '2026-12-04T09:00:00.000Z' });
    const second = await getPhapBaoVisibility(mock.env);
    expect(second).toEqual(first);
    expect(mock.getSelectCalls()).toBe(1);

    const updated = await setPhapBaoVisibility(mock.env, false, 'admin-1');
    expect(updated.enabled).toBe(false);
    expect(mock.getStored()?.enabled).toBe(0);
    expect(mock.getStored()?.updated_by).toBe('admin-1');

    const afterWrite = await getPhapBaoVisibility(mock.env);
    expect(afterWrite.enabled).toBe(false);
    expect(mock.getSelectCalls()).toBe(1);
  });

  it('syncs and persists client phapBaoFeature flag safely', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });

    syncPhapBaoFeatureFlag(false);
    expect(phapBaoFeature.enabled).toBe(false);
    expect(storage.get('tutam_feature_phap_bao_v1')).toBe('0');

    syncPhapBaoFeatureFlag(true);
    expect(phapBaoFeature.enabled).toBe(true);
    expect(storage.get('tutam_feature_phap_bao_v1')).toBe('1');
  });

  it('self-heals when app_feature_flags table is missing during admin write', async () => {
    let tableCreated = false;
    let storedEnabled: number | null = null;
    const db = {
      prepare(sql: string) {
        return {
          bind(...args: unknown[]) {
            return {
              async run() {
                if (sql.includes('CREATE TABLE IF NOT EXISTS app_feature_flags')) {
                  tableCreated = true;
                  return { success: true };
                }
                if (sql.includes('INSERT INTO app_feature_flags')) {
                  if (!tableCreated) throw new Error('D1_ERROR: no such table: app_feature_flags');
                  storedEnabled = Number(args[1]);
                  return { success: true, meta: { changes: 1 } };
                }
                return { success: true };
              },
            };
          },
        };
      },
    };
    const env = { DB: db } as unknown as CloudflareEnvLike;
    const result = await setPhapBaoVisibility(env, false, 'admin-1');
    expect(tableCreated).toBe(true);
    expect(storedEnabled).toBe(0);
    expect(result.enabled).toBe(false);
  });
});
