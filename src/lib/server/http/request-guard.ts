import type { CloudflareEnvLike, RateLimiterBinding } from '../cloudflare-context';
import { readSessionToken } from '../auth/sessions';
import type { InternalSession } from '../auth/types';
import { sha256 } from '../crypto';
import { apiError } from './responses';

// Bộ lọc token không cấp quyền; IP vẫn là trần chung chống xoay token/khách ẩn danh.
export async function guardRequest(
  request: Request,
  env: CloudflareEnvLike | null,
  requestId: string,
): Promise<Response | null> {
  if (env?.REQUEST_GUARD_ENABLED !== 'true') return null;
  const ip = request.headers.get('cf-connecting-ip');
  const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
  if (!ip || !env.RATE_LIMIT_SALT || !env.REQUEST_RATE_LIMITER?.limit || !env.CLIENT_RATE_LIMITER?.limit
    || (unsafe && (!env.WRITE_RATE_LIMITER?.limit || !env.CLIENT_WRITE_RATE_LIMITER?.limit))) {
    return denied(request, requestId, 503);
  }
  try {
    const token = readSessionToken(request, env);
    if (token) {
      const rejected = await checkClient(request, env, `token:${token}`);
      if (rejected) return denied(request, requestId, rejected);
    }
    const key = await sha256(`${env.RATE_LIMIT_SALT}:request-guard:v1:${ip}`);
    const read = await limit(env.REQUEST_RATE_LIMITER, key);
    if (read) return denied(request, requestId, read);
    if (unsafe) {
      const write = await limit(env.WRITE_RATE_LIMITER!, key);
      if (write) return denied(request, requestId, write);
    }
    return null;
  } catch {
    // Không cho lỗi binding đi tiếp tới D1, không ghi IP hoặc spam log mỗi request.
    return denied(request, requestId, 503);
  }
}

// Dùng principal đã đọc từ D1, không dùng cookie/header tự khai làm danh tính.
export async function guardAuthenticatedRequest(
  request: Request,
  env: CloudflareEnvLike | null,
  requestId: string,
  session: InternalSession | null,
): Promise<Response | null> {
  if (env?.REQUEST_GUARD_ENABLED !== 'true' || !session) return null;
  try {
    const rejected = await checkClient(request, env, `account:${session.appUserId}`);
    return rejected ? denied(request, requestId, rejected) : null;
  } catch {
    return denied(request, requestId, 503);
  }
}

async function checkClient(request: Request, env: CloudflareEnvLike, identity: string): Promise<429 | 503 | null> {
  if (!env.RATE_LIMIT_SALT || !env.CLIENT_RATE_LIMITER?.limit) return 503;
  const scope = mediaRequest(request) ? 'media' : 'web';
  const key = await sha256(`${env.RATE_LIMIT_SALT}:request-guard:v2:${scope}:${identity}`);
  const read = await limit(env.CLIENT_RATE_LIMITER, key);
  if (read) return read;
  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    if (!env.CLIENT_WRITE_RATE_LIMITER?.limit) return 503;
    const writeKey = await sha256(`${env.RATE_LIMIT_SALT}:request-guard:v2:write:${identity}`);
    return limit(env.CLIENT_WRITE_RATE_LIMITER, writeKey);
  }
  return null;
}

function mediaRequest(request: Request): boolean {
  if (!['GET', 'HEAD'].includes(request.method)) return false;
  const path = new URL(request.url).pathname;
  if (/^\/api\/public-media\/(?:audio\/dharma-journey\/[a-z0-9-]+\.m4a|dharma-journey\/packs\/v1\/(?:manifest\.json|pack-\d{2}-[a-f0-9]{12}\.bin))$/u.test(path)) return true;
  const drive = path.match(/^\/api\/audio\/drive\/([^/]+)$/u);
  if (drive) {
    try { return /^[A-Za-z0-9_-]{5,200}$/u.test(decodeURIComponent(drive[1])); }
    catch { return false; }
  }
  if (!path.startsWith('/api/media/')) return false;
  try {
    const key = decodeURIComponent(path.slice('/api/media/'.length));
    if (!/^(?:covers|content|pdfs)\/[A-Za-z0-9._/-]+$/u.test(key) || key.includes('..')) return false;
    if (key.startsWith('pdfs/')) return /\.pdf$/iu.test(key);
    return /\.(?:webp|png|jpe?g|gif|avif|svg)$/iu.test(key) || (key.startsWith('content/') && /\.pdf$/iu.test(key));
  } catch {
    return false;
  }
}

async function limit(binding: RateLimiterBinding, key: string): Promise<429 | 503 | null> {
  const result = await binding.limit({ key });
  return result?.success === true ? null : result?.success === false ? 429 : 503;
}

function denied(request: Request, requestId: string, status: 429 | 503): Response {
  const response = status === 429
    ? apiError(status, 'rate_limited', 'Truy cập quá nhanh. Vui lòng thử lại sau một phút.', requestId)
    : apiError(status, 'service_unavailable', 'Hệ thống tạm thời chưa sẵn sàng. Vui lòng thử lại sau.', requestId);
  response.headers.set('Retry-After', '60');
  response.headers.set('X-Request-Id', requestId);
  return request.method === 'HEAD' ? new Response(null, response) : response;
}
