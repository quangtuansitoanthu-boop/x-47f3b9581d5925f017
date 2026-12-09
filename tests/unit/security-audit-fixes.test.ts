import { describe, expect, it, vi } from 'vitest';
import { sanitizeStoredHtml } from '../../src/lib/domain/content-sanitizer';
import { sanitizeStoredHtml as workerSanitizeStoredHtml } from '../../src/worker/domain/content.js';
import { buildSelect, normalizeWrite, tableDefinition } from '../../src/worker/domain/data-contract.js';
import { corsPreflight } from '../../src/lib/server/http/cors';
import { isAllowedOrigin } from '../../src/lib/server/http/security';
import { createAdminMembersService } from '../../src/lib/server/services/admin-members';
import { localizeCampaignTitle, localizeCampaignDescription } from '../../src/lib/i18n/practice-campaigns';

describe('Security & Backend Audit Regression Tests (B1, B2, B3, B5)', () => {
  it('blocks nested tag reconstruction XSS in both TS and worker sanitizeStoredHtml (B1)', () => {
    const vectors = [
      '<<x>img src=x onerror=alert(1)>',
      '<<<<x>x>x>img src=x onerror=alert(1)>',
      '<scr<script>ipt>alert(1)</scr</script>ipt>',
      '<svg/onload=alert(1)>',
    ];
    for (const payload of vectors) {
      const tsOut = sanitizeStoredHtml(payload);
      const jsOut = workerSanitizeStoredHtml(payload);
      expect(tsOut).toBe(jsOut);
      expect(tsOut).not.toMatch(/onerror|onload|<script|<svg/iu);
    }
  });

  it('rejects arbitrary localhost ports and *.local origins against production URLs while keeping Capacitor origins (B2)', () => {
    const prodUrl = 'https://quangtu.vn/api/session';
    const devUrl = 'http://127.0.0.1:4173/api/session';

    for (const bad of ['http://localhost:9999', 'http://127.0.0.1:8080', 'http://attacker.local', 'https://sub.localhost']) {
      const prodReq = new Request(prodUrl, { method: 'OPTIONS', headers: { origin: bad } });
      expect(corsPreflight(prodReq), `corsPreflight should reject ${bad} on prod`).toBeNull();
      expect(isAllowedOrigin(bad, prodReq, { APP_ORIGIN: 'https://quangtu.vn' }), `isAllowedOrigin should reject ${bad} on prod`).toBe(false);
    }

    for (const nativeOrigin of ['capacitor://localhost', 'ionic://localhost', 'https://localhost', 'http://localhost']) {
      const prodReq = new Request(prodUrl, { method: 'OPTIONS', headers: { origin: nativeOrigin } });
      expect(corsPreflight(prodReq)?.headers.get('access-control-allow-origin')).toBe(nativeOrigin);
      expect(isAllowedOrigin(nativeOrigin, prodReq, { APP_ORIGIN: 'https://quangtu.vn' })).toBe(true);
    }

    const devReq = new Request(devUrl, { method: 'OPTIONS', headers: { origin: 'http://localhost:4173' } });
    expect(corsPreflight(devReq)?.headers.get('access-control-allow-origin')).toBe('http://localhost:4173');
    expect(isAllowedOrigin('http://localhost:4173', devReq, {})).toBe(true);
  });

  it('removes suspended member comments before deleting the user so hidden comments do not resurface (B3)', async () => {
    const executed: string[] = [];
    const db = {
      prepare(sql: string) {
        const stmt = {
          bind(..._args: unknown[]) { return stmt; },
          async first() {
            if (sql.includes('FROM app_users WHERE id = ?')) {
              return { id: 'u-bad', name: 'Bad', email: 'bad@example.com', role: 'user', status: 'suspended', suspended_at: '2026-01-01T00:00:00Z', avatar_url: '', created_at: '', updated_at: '' };
            }
            return null;
          },
          async run() {
            executed.push(sql);
            return { meta: { changes: 1 } };
          },
        };
        return stmt;
      },
      async batch(stmts: Array<{ run(): Promise<{ meta: { changes: number } }> }>) {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        return out;
      },
    };
    const service = createAdminMembersService({ DB: db as never }, { appUserId: 'admin-1', role: 'admin' } as never);
    await service.remove('u-bad');
    expect(executed.some(sql => /DELETE FROM binh_luan\s+WHERE author_user_id = \?/iu.test(sql))).toBe(true);
  });

  it('guards NaN limit and preserves video track metadata in worker data-contract.js (B5)', () => {
    const query = buildSelect('baiviet', tableDefinition('baiviet'), new URL('https://quangtu.vn/api/data/baiviet?limit=abc'), null);
    expect(Number.isFinite(query.bindings.at(-1))).toBe(true);
    expect(query.bindings.at(-1)).toBe(500);

    const written = normalizeWrite('phap_thoai', tableDefinition('phap_thoai'), {
      tracks: [{ url: 'https://media.quangtu.vn/v.mp4', title: 'Video 1', media_type: 'video', aspect_ratio: '16:9' }],
    }, { role: 'admin' });
    expect(JSON.parse(written.tracks)).toEqual([
      { url: 'https://media.quangtu.vn/v.mp4', title: 'Video 1', media_type: 'video', aspect_ratio: '16:9' },
    ]);
  });

  it('translates Vietnamese diacritic campaign titles with Unicode word boundaries and matches 1,080 count (C3)', () => {
    expect(localizeCampaignTitle('Niệm 1 triệu biến thần chú Đại Bi', true))
      .toContain('RECITE 1 MILLION RECITATIONS OF MANTRA');
    expect(localizeCampaignTitle('Cùng nhau lạy Ngài Địa Tạng Bồ Tát', true))
      .toBe('TOGETHER PROSTRATIONS TO KSITIGARBHA BODHISATTVA');
    expect(localizeCampaignDescription('Cùng nhau tụng 1080 biến kinh Địa Tạng', true, '49851afe-c4aa-48c1-9eae-7866ac1b5d15'))
      .toContain('1,080');
  });
});
