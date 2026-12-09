import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { assertRemoteScripturesNotBundled, remoteScriptureIds } from '../../scripts/lib/remote-scripture-bundle-policy.mjs';
import { syncOfflineContent } from '../../scripts/sync-offline-content.mjs';

const prefix = path.join(tmpdir(), 'tutam-remote-scripture-');
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    if (!path.resolve(root).startsWith(prefix)) throw new Error('Unexpected temporary root');
    rmSync(root, { recursive: true, force: true });
  }
});
function fixture() {
  const root = mkdtempSync(prefix);
  roots.push(root);
  mkdirSync(path.join(root, 'src/lib/data'), { recursive: true });
  writeFileSync(path.join(root, 'src/lib/data/remote-scriptures-catalog.json'), JSON.stringify({ schemaVersion: 1, books: [{ id: 'new-scripture' }] }));
  return root;
}

it('refuses accidentally bundled remote text without deleting it', () => {
  const root = fixture();
  const file = path.join(root, 'static/offline-data/chapters/new-scripture.json');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, 'Do not silently delete this source');
  expect(() => assertRemoteScripturesNotBundled(root)).toThrow('must not ship');
  expect(readFileSync(file, 'utf8')).toBe('Do not silently delete this source');
});

it('detects remote packs left in an output directory and keeps legacy books allowed', () => {
  const root = fixture();
  mkdirSync(path.join(root, 'static/offline-data/chapters'), { recursive: true });
  writeFileSync(path.join(root, 'static/offline-data/chapters/legacy.json'), '[]');
  expect(() => assertRemoteScripturesNotBundled(root)).not.toThrow();
  const directory = path.join(root, 'build/scriptures/packs');
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, 'unexpected.json'), '{}');
  expect(() => assertRemoteScripturesNotBundled(root, ['static', 'build'])).toThrow('must not ship');
});

it('excludes R2-only books from build-time content downloads even if the old API lists them', async () => {
  const root = fixture();
  const fetcher = vi.fn(async (url: URL) => {
    expect(url.pathname).toBe('/api/content-updates');
    expect(url.searchParams.has('action')).toBe(false);
    return new Response(JSON.stringify({ items: [{ kind: 'article', group: 'scripture', mode: 'full', version: 'a'.repeat(64),
      row: { id: 'new-scripture', tieu_de: 'NEW SCRIPTURE' } }], articlesNext: null, talksNext: null, chapterIndexVersion: 1 }), {
      headers: { 'content-type': 'application/json' },
    });
  });
  const result = await syncOfflineContent({ root, fetcher });
  expect(result.requests).toBe(1);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(existsSync(path.join(root, 'static/offline-data/chapters/new-scripture.json'))).toBe(false);
  expect(JSON.parse(readFileSync(path.join(root, 'static/offline-bundled-articles.json'), 'utf8'))).toEqual([]);
  expect(remoteScriptureIds(root).has('new-scripture')).toBe(true);
});
