/**
 * Client hooks — chạy trước khi app SvelteKit khởi tạo.
 *
 * Bản native (Capacitor, adapter-static) không có server `/api/*`: mọi fetch
 * tương đối `/api/...` trong WebView trả về `index.html` -> JSON lỗi / sách
 * không mở / Pháp thoại rỗng. Thay vì sửa từng chỗ gọi (hàng chục file),
 * bọc `window.fetch` một lần để tự rewrite `/api/*` sang backend remote.
 * Web giữ nguyên vì `resolveApiUrl()` chỉ rewrite khi chạy native.
 */
import type { HandleClientError } from '@sveltejs/kit';
import { isHtmlResponse, resolveApiUrl } from '$lib/browser/native-api';
import { readOfflineApiResponse, storeApiResponse } from '$lib/browser/native-api-cache';
import { availableContentResponse, blockedContentRequest } from '$lib/browser/ios-content-policy';
import { NATIVE_BACKEND_ORIGINS } from '$lib/browser/native-backend-origin';
import { requestDeadline } from '$lib/browser/network-deadline';

function installNativeApiFetch(): void {
  if (typeof window === 'undefined') return;
  const marker = '__tutamNativeApiFetch';
  const win = window as unknown as Record<string, unknown>;
  if (win[marker]) return;
  // Chỉ bật trong bản build Capacitor (dev web trên localhost không bị ảnh hưởng).
  const isCapacitorBuild = import.meta.env.VITE_CAPACITOR_BUILD === '1'
    || (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() === true;
  if (!isCapacitorBuild) return;
  // Chỉ cần rewrite khi resolveApiUrl thực sự đổi URL (native runtime).
  if (resolveApiUrl('/api/health') === '/api/health') return;

  const originalFetch = window.fetch.bind(window);
  const sameOrigin = window.location.origin;

  const rewrite = (url: string): string => {
    if (url.startsWith('/api/') || url === '/api') return resolveApiUrl(url);
    if (url.startsWith(`${sameOrigin}/api/`)) return resolveApiUrl(url.slice(sameOrigin.length));
    return url;
  };

  /** URL API backend (sau rewrite) hoặc null nếu không phải API. */
  const apiUrlOf = (target: string): URL | null => {
    try {
      const url = new URL(target, sameOrigin);
      if (!url.pathname.startsWith('/api/')) return null;
      if (!NATIVE_BACKEND_ORIGINS.some(origin => origin === url.origin) && !/(^|\.)quangtu\.vn$/iu.test(url.hostname)) return null;
      return url;
    } catch {
      return null;
    }
  };

  const isPublicReadPath = (pathname: string) =>
    /^\/api\/(?:articles|talks|app-version|content-updates|public-stats|data|media|public-media)(?:\/|$)/u.test(pathname);

  const tryWorkersFailover = async (
    apiUrl: URL,
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response | null> => {
    if (apiUrl.origin !== 'https://quangtu.vn' || !isPublicReadPath(apiUrl.pathname)) return null;
    void import('$lib/browser/url-fallback').then(({ refreshRemoteOrigin }) => refreshRemoteOrigin()).catch(() => undefined);
    const workerTarget = `${NATIVE_BACKEND_ORIGINS[0]}${apiUrl.pathname}${apiUrl.search}`;
    const failoverInit: RequestInit = { ...(init ?? {}), credentials: 'omit' };
    try {
      const response = input instanceof Request
        ? await originalFetch(new Request(workerTarget, input), failoverInit)
        : await originalFetch(workerTarget, failoverInit);
      if (response.ok && !isHtmlResponse(response)) {
        void storeApiResponse(new URL(workerTarget), response);
      }
      return response;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      return null;
    }
  };

  const withOfflineFallback = async (
    apiUrl: URL,
    input: RequestInfo | URL,
    init: RequestInit | undefined,
    run: (signal?: AbortSignal) => Promise<Response>,
  ): Promise<Response> => {
    const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (!offlineNow) {
      const callerSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
      const deadline = requestDeadline(callerSignal, 12_000);
      try {
        const response = await run(deadline.signal);
        deadline.dispose();
        if (response.ok && !isHtmlResponse(response)) {
          void storeApiResponse(apiUrl, response);
          return response;
        }
        // Lỗi server (5xx) hoặc trả HTML (kể cả trang đỗ tên miền): thử workers.dev rồi mới lùi về cache.
        if (response.status >= 500 || isHtmlResponse(response)) {
          const workerRes = await tryWorkersFailover(apiUrl, input, init);
          if (workerRes && workerRes.ok && !isHtmlResponse(workerRes)) return workerRes;
          const fallback = await readOfflineApiResponse(apiUrl).catch(() => null);
          if (fallback) return fallback;
          if (workerRes) return workerRes;
        }
        // Quá giới hạn request (429): không gửi thêm failover, lùi thẳng về cache/gói offline.
        if (response.status === 429) {
          const fallback = await readOfflineApiResponse(apiUrl).catch(() => null);
          if (fallback) return fallback;
        }
        return response;
      } catch (error) {
        deadline.dispose();
        if (error instanceof DOMException && error.name === 'AbortError') throw error;
        const workerRes = await tryWorkersFailover(apiUrl, input, init);
        // Giữ lỗi phân quyền/4xx thật; lỗi server, HTML hoặc 429 vẫn thử bản offline.
        if (workerRes && (workerRes.status === 401 || workerRes.status === 403
          || (workerRes.status < 500 && workerRes.status !== 429 && !isHtmlResponse(workerRes)))) return workerRes;
        const fallback = await readOfflineApiResponse(apiUrl).catch(() => null);
        if (fallback) return fallback;
        if (workerRes) return workerRes;
        throw error;
      }
    }
    const fallback = await readOfflineApiResponse(apiUrl).catch(() => null);
    if (fallback) return fallback;
    return run();
  };

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    try {
      const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const target = rewrite(rawUrl);
      const method = String(init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
      if (method === 'GET' && blockedContentRequest(new URL(target, sameOrigin))) {
        return Promise.resolve(new Response('null', { status: 404, headers: { 'content-type': 'application/json' } }));
      }
      const run = (signal?: AbortSignal): Promise<Response> => {
        const nextInit = signal ? { ...(init ?? {}), signal } : init;
        if (target === rawUrl) return originalFetch(input, nextInit);
        if (input instanceof Request) return originalFetch(new Request(target, input), nextInit);
        return originalFetch(target, nextInit);
      };
      const apiUrl = apiUrlOf(target);
      // Session and health require a live server result, never a bundled 200.
      if (apiUrl && method === 'GET' && !['/api/session', '/api/health'].includes(apiUrl.pathname)) {
        const response = withOfflineFallback(apiUrl, input, init, run);
        return /^\/api\/(?:articles|talks|content-updates|data\/(?:baiviet|tap_noi_dung|phap_thoai))(?:\/|$)/u.test(apiUrl.pathname)
          ? response.then(availableContentResponse) : response;
      }
      return run();
    } catch {
      return originalFetch(input, init);
    }
  };
  win[marker] = true;
}

installNativeApiFetch();

export const handleError: HandleClientError = ({ error }) => {
  console.error('[client-error]', error);
  return { message: 'Đã xảy ra lỗi. Vui lòng thử lại.' };
};
