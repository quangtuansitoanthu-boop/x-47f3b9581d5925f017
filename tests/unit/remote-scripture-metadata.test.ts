import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { buildSelect, tableDefinition } from '../../src/lib/server/domain/data-contract';
import { buildSelect as legacySelect, tableDefinition as legacyTable } from '../../src/worker/domain/data-contract.js';
import seed from '../../src/lib/data/remote-scriptures-catalog.json';

const publicExpected = ['complete'];
const regularExpected = ['complete', 'draft', 'null-status', 'published', 'updating'];
function values(input: unknown[]): Array<string | number | null> {
  return input.map(value => {
    if (value === null || typeof value === 'number' || typeof value === 'string') return value;
    throw new Error('Unexpected SQL fixture binding');
  });
}
function database() {
  const db = new DatabaseSync(':memory:');
  // Legacy NULL status is deliberate: a hidden-status predicate must not suppress it for admins.
  db.exec(`CREATE TABLE baiviet(id TEXT PRIMARY KEY,tieu_de TEXT,trang_thai TEXT);
    INSERT INTO baiviet VALUES ('complete','Complete','Hoàn thành'),('draft','Draft','Bản nháp'),
    ('null-status','Legacy',NULL),('published','Published','cong_khai'),('updating','Updating','Đang cập nhật'),
    ('unknown-internal','Internal','R2_METADATA');`);
  db.prepare('INSERT INTO baiviet VALUES(?,?,?)').run(seed.books[0].id, seed.books[0].editions.vi.title, 'R2_METADATA');
  return db;
}
function queries(role: 'guest' | 'user' | 'admin', id?: string) {
  const principal = { role, appUserId: role === 'guest' ? null : 'fixture-owner' };
  const url = new URL('https://fixture.test/api/data/baiviet?select=id&order=id.asc');
  if (id) url.searchParams.set('id', `eq.${id}`);
  return [
    buildSelect('baiviet', tableDefinition('baiviet'), { select: 'id', order: 'id.asc', ...(id ? { filters: { id: `eq.${id}` } } : {}) }, principal),
    legacySelect('baiviet', legacyTable('baiviet'), url, principal),
  ];
}

describe('internal R2 metadata remains outside legacy article catalogs', () => {
  it.each(['guest', 'user', 'admin'] as const)('preserves existing %s visibility in both SQL builders', role => {
    const db = database();
    try {
      for (const query of queries(role)) {
        expect(db.prepare(query.sql).all(...values(query.bindings)).map(row => row.id))
          .toEqual(role === 'admin' ? regularExpected : publicExpected);
      }
      expect(db.prepare("SELECT trang_thai FROM baiviet WHERE id='null-status'").get()?.trang_thai).toBeNull();
    } finally { db.close(); }
  });

  it('does not let an explicit admin ID filter expose a remote stub', () => {
    const db = database();
    try {
      for (const id of [seed.books[0].id, 'unknown-internal']) {
        for (const query of queries('admin', id)) expect(db.prepare(query.sql).all(...values(query.bindings))).toEqual([]);
      }
      for (const query of queries('admin', 'null-status')) {
        expect(db.prepare(query.sql).all(...values(query.bindings)).map(row => row.id)).toEqual(['null-status']);
      }
    } finally { db.close(); }
  });
});
