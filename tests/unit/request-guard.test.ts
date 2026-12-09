import { describe, expect, it, vi } from 'vitest';
import type { CloudflareEnvLike } from '../../src/lib/server/cloudflare-context';
import { guardRequest } from '../../src/lib/server/http/request-guard';

function makeEnv(overrides: Partial<CloudflareEnvLike> = {}): CloudflareEnvLike {
  return {
    DB: {
      prepare: vi.fn(),
      batch: vi.fn(),
    } as unknown as CloudflareEnvLike['DB'],
    RATE_LIMIT_SALT: 'test-rate-limit-salt',
    REQUEST_GUARD_ENABLED: 'true',
    REQUEST_RATE_LIMITER: { limit: vi.fn(async () => ({ success: true })) },
    WRITE_RATE_LIMITER: { limit: vi.fn(async () => ({ success: true })) },
    CLIENT_RATE_LIMITER: { limit: vi.fn(async () => ({ success: true })) },
    CLIENT_WRITE_RATE_LIMITER: { limit: vi.fn(async () => ({ success: true })) },
    ...overrides,
  };
}

describe('request guard', () => {
  it('returns null when REQUEST_GUARD_ENABLED is not true', async () => {
    const request = new Request('https://quangtu.vn/api/articles');
    const result = await guardRequest(request, makeEnv({ REQUEST_GUARD_ENABLED: 'false' }), 'req-1');
    expect(result).toBeNull();
  });

  it('allows normal requests when rate limiters pass', async () => {
    const request = new Request('https://quangtu.vn/api/articles', {
      headers: { 'cf-connecting-ip': '203.0.113.10' },
    });
    const result = await guardRequest(request, makeEnv(), 'req-2');
    expect(result).toBeNull();
  });

  it('returns 429 with Retry-After when REQUEST_RATE_LIMITER rejects', async () => {
    const request = new Request('https://quangtu.vn/api/articles', {
      headers: { 'cf-connecting-ip': '203.0.113.10' },
    });
    const env = makeEnv({
      REQUEST_RATE_LIMITER: { limit: vi.fn(async () => ({ success: false })) },
    });
    const result = await guardRequest(request, env, 'req-3');
    expect(result).not.toBeNull();
    expect(result?.status).toBe(429);
    expect(result?.headers.get('Retry-After')).toBe('60');
  });

  it('enforces WRITE_RATE_LIMITER for non-GET requests', async () => {
    const request = new Request('https://quangtu.vn/api/articles/1/comments', {
      method: 'POST',
      headers: { 'cf-connecting-ip': '203.0.113.10' },
    });
    const env = makeEnv({
      WRITE_RATE_LIMITER: { limit: vi.fn(async () => ({ success: false })) },
    });
    const result = await guardRequest(request, env, 'req-4');
    expect(result).not.toBeNull();
    expect(result?.status).toBe(429);
  });
});
