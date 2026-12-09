import type { LayoutServerLoad } from './$types';
import type { CloudflareEnvLike } from '$lib/server/cloudflare-context';
import { publicSession } from '$lib/server/auth/sessions';
import { getPhapBaoVisibility } from '$lib/server/services/phap-bao';

const loadWebSession: LayoutServerLoad = async ({ locals, platform, setHeaders }) => {
  // Chỉ phiên riêng cấm cache; vỏ khách cần được service worker giữ lại cho offline.
  setHeaders({
    'cache-control': locals.session ? 'private, no-store' : 'no-cache',
    'vary': 'CF-IPCountry, Cookie',
  });
  const phapBao = await getPhapBaoVisibility((platform?.env as CloudflareEnvLike | undefined) ?? null);
  return {
    session: publicSession(locals.session ?? null),
    sessionVerified: true,
    phapBaoEnabled: phapBao.enabled,
    initialLocale: (locals.locale === 'en' ? 'en' : 'vi') as 'vi' | 'en',
  };
};

// An undefined native load is omitted from the client manifest: the static SPA
// must never request a root __data.json from its local asset server.
export const load = import.meta.env.VITE_CAPACITOR_BUILD === '1' ? undefined : loadWebSession;
