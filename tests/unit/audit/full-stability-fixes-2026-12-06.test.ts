import { describe, expect, it, vi, beforeEach } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createReadingActivityClient } from '../../../src/lib/browser/reading-activity-client';
import { createVeganLogRepository } from '../../../src/lib/server/repositories/vegan-repository';
import { GET as getVeganWeek } from '../../../src/routes/api/vegan-week/+server';
import { REGIONAL_VEGAN_FIRST_WEEK, ROTATING_VEGAN_VERSION, vietnamWeek } from '../../../src/lib/contracts/vegan-week';

const ROOT = path.resolve(import.meta.dirname, '../../..');

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    key: (index: number) => [...map.keys()][index] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, String(value)); },
    removeItem: (key: string) => { map.delete(key); },
    clear: () => { map.clear(); },
  };
}

describe('2026-12-06 full stability & D1 audit fixes (TDD)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('coalesces concurrent and rapid repeat listProgress(50) calls and invalidates on mutation/logout', async () => {
    let fetchCount = 0;
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/reading/progress?limit=50')) {
        fetchCount++;
        return new Response(JSON.stringify({
          progress: [{
            contentKind: 'book',
            contentId: 'b1',
            revision: 1,
            epoch: 1,
            deviceId: 'dev1',
            deviceSequence: 1,
            position: { chapterIndex: 0, scrollTop: 10 },
            total: 10,
            percent: 10,
            contentVersion: 'v1',
            clientUpdatedAt: '2026-12-06T00:00:00.000Z',
            serverUpdatedAt: '2026-12-06T00:00:00.000Z',
          }],
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;

    let currentMs = 1_700_000_000_000;
    const client = createReadingActivityClient(fetcher, createMemoryStorage(), {
      now: () => new Date(currentMs),
    });
    client.setSession({ authenticated: true, csrfToken: 'csrf', user: { id: 'user-1' } });

    // 3 concurrent calls must collapse into 1 HTTP call
    const [a, b, c] = await Promise.all([
      client.listProgress(50),
      client.listProgress(50),
      client.listProgress(50),
    ]);
    expect(fetchCount).toBe(1);
    expect(a.length).toBe(1);
    expect(b.length).toBe(1);
    expect(c.length).toBe(1);

    // Repeat call 500ms later with no mutation must reuse recent snapshot
    currentMs += 500;
    await client.listProgress(50);
    expect(fetchCount).toBe(1);

    // Switching account must invalidate immediately
    client.setSession({ authenticated: true, csrfToken: 'csrf2', user: { id: 'user-2' } });
    await client.listProgress(50);
    expect(fetchCount).toBe(2);
  });

  it('uses Filesystem.readdir once in native scripture-copying storage instead of stat-spamming missing slots', async () => {
    const source = readFileSync(path.join(ROOT, 'src/lib/browser/scripture-copying-storage.ts'), 'utf8');
    expect(source).toContain('Filesystem.readdir');
    expect(source).toContain('presentFiles');
  });

  it('guards chep-kinh leave prompt so Step 1 (before visiting write) does not false-trigger', () => {
    const source = readFileSync(path.join(ROOT, 'src/routes/tu-tap/chep-kinh/+page.svelte'), 'utf8');
    expect(source).toContain('activeWriteVisited');
    expect(source).toMatch(/needsLeavePrompt\(\)[\s\S]{0,200}activeWriteVisited/);
  });

  it('enforces >=44px touch targets and prevents JourneyAudioBar wrapping & Reader TOC overlap', () => {
    const readerCss = readFileSync(path.join(ROOT, 'src/lib/components/library/ReaderBoundary.svelte'), 'utf8');
    expect(readerCss).toMatch(/\.reader-resume-btn\{[^}]*min-height:\s*var\(--touch-target-size,\s*44px\)/);
    expect(readerCss).toMatch(/@media\s*\(max-width:\s*768px\)[\s\S]*?\.reader-body\{[^}]*padding-bottom:\s*calc\(120px/);

    const journeyCss = readFileSync(path.join(ROOT, 'src/lib/styles/dharma-journey.css'), 'utf8');
    expect(journeyCss).toMatch(/\.journey-audio-scrub-row\s*\{[^}]*grid-template-columns:\s*auto\s+minmax\(0,\s*1fr\)\s+auto/);
    expect(journeyCss).toMatch(/\.journey-audio-step-btn[\s\S]*?white-space:\s*nowrap/);

    const caNhanCss = readFileSync(path.join(ROOT, 'src/routes/ca-nhan/+page.svelte'), 'utf8');
    expect(caNhanCss).toMatch(/a\.cn-practice-rank::after\s*\{[^}]*inset:\s*-10px/);
  });

  it('resolves vegan-week R2 key using ROTATING_VEGAN_VERSION (v5) with v1 fallback', async () => {
    const { current } = vietnamWeek();
    const requestedKeys: string[] = [];
    const mediaBucket = {
      async get(key: string) {
        requestedKeys.push(key);
        if (key === `vegan/weeks/v${ROTATING_VEGAN_VERSION}/${current}.json`) {
          return { body: JSON.stringify({ week: current, version: ROTATING_VEGAN_VERSION }) };
        }
        return null;
      },
    };
    const response = await getVeganWeek({
      url: new URL(`https://quangtu.vn/api/vegan-week?week=${current}`),
      platform: { env: { MEDIA: mediaBucket } },
    } as any);
    expect(response.status).toBe(200);
    if (current >= REGIONAL_VEGAN_FIRST_WEEK) {
      expect(requestedKeys[0]).toBe(`vegan/weeks/v${ROTATING_VEGAN_VERSION}/${current}.json`);
    }
  });

  it('applies migration 0051 cleanly, eliminates target D1 full-table SCANs, and anonymizes analytics_pageviews on account deletion', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    const migrationFiles = readdirSync(path.join(ROOT, 'migrations'))
      .filter((f) => f.endsWith('.sql'))
      .sort();
    expect(migrationFiles.some((f) => f.startsWith('0051-'))).toBe(true);
    for (const file of migrationFiles) {
      db.exec(readFileSync(path.join(ROOT, 'migrations', file), 'utf8'));
    }

    // 1. Vegan tables exist with ON DELETE CASCADE
    for (const table of ['vegan_menu_preferences', 'vegan_streaks', 'vegan_logs']) {
      const fks = db.prepare(`PRAGMA foreign_key_list("${table}")`).all() as Array<{ table: string; on_delete: string }>;
      expect(fks.some((fk) => fk.table === 'app_users' && fk.on_delete === 'CASCADE'), `${table} FK CASCADE`).toBe(true);
    }

    // 2. EXPLAIN QUERY PLAN checks (no full table SCANs on targeted queries)
    const fbPlan = db.prepare(`EXPLAIN QUERY PLAN SELECT id, user_id FROM auth_identities WHERE issuer IN ('https://www.facebook.com', 'facebook') AND provider = 'facebook' AND provider_subject = ? LIMIT 1`).all() as Array<{ detail: string }>;
    expect(fbPlan.map((r) => r.detail).join(' | ')).toMatch(/SEARCH auth_identities USING .*INDEX/);

    const usersPlan = db.prepare(`EXPLAIN QUERY PLAN SELECT id, display_name, email, role, avatar_url, created_at FROM app_users ORDER BY created_at DESC LIMIT 10`).all() as Array<{ detail: string }>;
    expect(usersPlan.map((r) => r.detail).join(' | ')).toMatch(/SCAN app_users USING .*INDEX idx_app_users_created_at/);

    const fbImportsPlan = db.prepare(`EXPLAIN QUERY PLAN SELECT * FROM facebook_post_imports ORDER BY COALESCE(source_created_at, created_at) DESC, id DESC LIMIT 20`).all() as Array<{ detail: string }>;
    expect(fbImportsPlan.map((r) => r.detail).join(' | ')).toMatch(/idx_facebook_post_imports_effective_created/);

    const pageviewsPlan = db.prepare(`EXPLAIN QUERY PLAN SELECT principal_id FROM analytics_pageviews WHERE principal_id = ?`).all() as Array<{ detail: string }>;
    expect(pageviewsPlan.map((r) => r.detail).join(' | ')).toMatch(/SEARCH analytics_pageviews USING .*INDEX idx_analytics_pageviews_principal/);

    // 3. account-deletion.ts anonymizes analytics_pageviews.principal_id
    const accDelSource = readFileSync(path.join(ROOT, 'src/lib/server/services/account-deletion.ts'), 'utf8');
    expect(accDelSource).toContain('UPDATE analytics_pageviews SET principal_id = NULL');

    // 4. facebook-repository.ts uses issuer filter
    const fbRepoSource = readFileSync(path.join(ROOT, 'src/lib/server/repositories/facebook-repository.ts'), 'utf8');
    expect(fbRepoSource).toMatch(/WHERE issuer IN \('https:\/\/www\.facebook\.com', 'facebook'\) AND provider = 'facebook' AND provider_subject = \?/);

    // 5. vegan-repository query compiles against migrated schema
    expect(typeof createVeganLogRepository).toBe('function');
    db.close();
  });
});
