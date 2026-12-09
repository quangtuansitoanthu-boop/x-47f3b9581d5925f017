import { openOfflineResponseCache } from './offline-response-cache';
import { resolvePublicUpdateUrl } from './native-api';
import { CONTENT_IMAGE_CACHE } from '$lib/contracts/content-updates';
import { isNativeApp } from './native-platform';

export function openRemoteScriptureCache() {
  return openOfflineResponseCache('tutam-remote-scriptures-v1');
}

export function remoteScripturePublicUrl(key: string): string {
  return resolvePublicUpdateUrl(`/api/public-media/${key}`);
}

export function remoteScriptureCdnUrl(key: string): string {
  return `https://media.quangtu.vn/${key}`;
}

/** Capacitor 7.6.9 giữ browser fetch trước proxy iOS đang buffer toàn bộ GET. */
export function remoteScriptureFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (isNativeApp() && typeof window !== 'undefined') {
    const original = (window as Window & { CapacitorWebFetch?: typeof fetch }).CapacitorWebFetch;
    if (typeof original === 'function') return original.call(window, input, init);
  }
  return fetch(input, init);
}

/** Dùng kho bìa hiện có để catalog vẫn mở bìa ngoại tuyến sau khi khởi động lại. */
export async function cacheRemoteScriptureAssets(assets: ReadonlyArray<{ key: string; bytes: Uint8Array }>): Promise<void> {
  const covers = assets.filter(asset => /^scriptures\/covers\/[a-f0-9]{64}\.webp$/u.test(asset.key));
  if (!covers.length) return;
  const cache = await openOfflineResponseCache(CONTENT_IMAGE_CACHE);
  for (const asset of covers) {
    const sources = new Set([remoteScripturePublicUrl(asset.key), `/api/public-media/${asset.key}`, `https://media.quangtu.vn/${asset.key}`]);
    for (const source of sources) await cache.put(source, new Response(new Uint8Array(asset.bytes).buffer, {
      headers: { 'content-type': 'image/webp', 'x-cover-saved-at': String(Date.now()) },
    }));
  }
}
