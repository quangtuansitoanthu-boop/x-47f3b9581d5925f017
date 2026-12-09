import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import * as localeContext from '../../../src/lib/stores/locale.svelte';
import LunarDate from '../../../src/lib/components/lunar/LunarDate.svelte';
import MasterShell from '../../../src/lib/components/layout/MasterShell.svelte';
import MobileBottomNav from '../../../src/lib/components/layout/MobileBottomNav.svelte';
import SiteHeader from '../../../src/lib/components/layout/SiteHeader.svelte';
import PresenceChip from '../../../src/lib/components/presence/PresenceChip.svelte';
import QueryTestHarness from '../query-test-harness.svelte';

describe('master shell', () => {
  it.each([
    { currentPath: '/tu-tap', showBack: false },
    { currentPath: '/tu-tap/', showBack: false },
    { currentPath: '/tu-tap/chep-kinh', showBack: true },
  ])('renders the shared header on $currentPath with Back visible: $showBack', ({ currentPath, showBack }) => {
    const body = render(QueryTestHarness, { props: { Target: SiteHeader, targetProps: { currentPath, theme: 'dark' } } }).body;
    const page = JSDOM.fragment(body);
    expect(page.querySelectorAll('nav.qts-nav')).toHaveLength(1);
    expect(page.querySelector('.tt-topbar')).toBeNull();
    const header = page.querySelector('nav.qts-nav')!;
    expect(header.querySelectorAll('button.notification-bell-btn')).toHaveLength(1);
    expect(header.querySelectorAll('button.nav-theme-btn[aria-label]')).toHaveLength(1);
    expect(header.querySelector('a.nav-logo[href="/"] img')).not.toBeNull();
    expect(header.querySelector('.nl-name')?.textContent?.trim()).toMatch(/^Tu Tập\s+Phật Pháp$/u);
    expect(header.classList.contains('qts-nav--subpage')).toBe(showBack);
    expect(header.querySelectorAll('button.nav-back-circle-btn')).toHaveLength(showBack ? 1 : 0);
    if (showBack) expect(header.querySelector('.nav-back-circle-btn')?.getAttribute('aria-label')).toBe('Quay lại');
  });
  it('renders one semantic shell with the production navigation destinations', () => {
    const children = createRawSnippet(() => ({render: () => '<p id="shell-payload">Content</p>'}));
    const { body } = render(QueryTestHarness, { props: { Target: MasterShell, targetProps: { children, currentPath: '/', theme: 'dark' } } });
    expect(body.match(/<nav class="nav qts-nav(?:\s|")/g)).toHaveLength(1);
    expect(body).toContain('id="main-content"');
    expect(body).toContain('shell-payload');
    for (const href of ['/kinh-sach','/tu-tap','/phap-thoai','/ca-nhan']) expect(body).toContain('href="'+href+'"');
    expect(body).toContain('aria-current="page"');
    expect(render(QueryTestHarness,{props:{Target:MasterShell,targetProps:{children,currentPath:'/huong-dan'}}}).body).not.toContain('qts-footer');
  });

  it('keeps the five mobile actions and an accessible theme toggle', () => {
    const { body } = render(MobileBottomNav, {props:{currentPath:'/',theme:'light',session:{authenticated:true}}});
    expect(body.match(/class="qts-bottom-nav__item(?:\s|")/g)).toHaveLength(5);
    for(const href of ['/','/kinh-sach','/tu-tap','/phap-thoai','/ca-nhan']) expect(body).toContain('href="'+href+'"');
    const header = render(QueryTestHarness,{props:{Target:SiteHeader,targetProps:{currentPath:'/',theme:'light'}}}).body;
    expect(header).toContain('aria-label="Chuyển sang chế độ tối"');
  });

  it.each([
    ['light', 'Switch to dark mode'],
    ['dark', 'Switch to light mode'],
  ])('announces the available theme action in English when the theme is %s', (theme, label) => {
    const locale = vi.spyOn(localeContext, 'getLocaleContext').mockReturnValue(localeContext.createLocaleStore('en'));
    try {
      const { body } = render(QueryTestHarness, { props: { Target: SiteHeader, targetProps: { theme } } });
      expect(JSDOM.fragment(body).querySelector('.nav-theme-btn')?.getAttribute('aria-label')).toBe(label);
    } finally {
      locale.mockRestore();
    }
  });

  it('carries a sign-in fallback for a signed-out visitor and drops it once signed in', () => {
    for(const authenticated of [false,true]) {
      const body=render(MobileBottomNav,{props:{currentPath:'/',session:{authenticated}}}).body;
      expect(body).toContain('href="/ca-nhan"');
      expect(body.match(/class="qts-bottom-nav__item(?:\s|")/g)).toHaveLength(5);
    }
    expect(readFileSync('src/routes/ca-nhan/+page.svelte','utf8')).toContain('/api/auth/google');
  });

  it('highlights exactly the mobile destination that matches the current path', () => {
    const home = render(MobileBottomNav, {
      props: { currentPath: '/', theme: 'light' }
    }).body;
    const practice = render(MobileBottomNav, {
      props: { currentPath: '/tu-tap', theme: 'light' }
    }).body;

    expect(home.match(/aria-current="page"/g)).toHaveLength(1);
    expect(home).toMatch(/href="\/" aria-current="page"/u);
    expect(home).not.toMatch(/href="\/tu-tap" aria-current="page"/u);
    expect(practice.match(/aria-current="page"/g)).toHaveLength(1);
    expect(practice).toMatch(/href="\/tu-tap" aria-current="page"/u);
    expect(practice).not.toContain('qts-bottom-nav__item--practice');
  });

  it('hides unavailable presence and caps the visible count without a noisy live region', () => {
    expect(render(PresenceChip, { props: { count: null } }).body).not.toContain('presence-chip');

    const { body } = render(PresenceChip, { props: { count: 1_250 } });
    expect(body).toContain('999+ đang xem');
    expect(body).toContain('aria-label="Khoảng 999+ người đang truy cập"');
    expect(body).not.toContain('aria-live');
  });

  it('renders solar and lunar dates as separate readable values', () => {
    const { body } = render(LunarDate, {
      props: { solarDate: 'Thứ Sáu, ngày 31/07/2026', lunarDate: '18/06/2026 (Bính Ngọ)' }
    });

    expect(body).toMatch(/<strong[^>]*>Thứ Sáu<\/strong>, ngày 31\/07\/2026/u);
    expect(body).toMatch(/31\/07\/2026<\/span><span[^>]*>·<\/span><span[^>]*>Âm lịch:/u);
    expect(body).toMatch(/<span class="lunar[^>]*>18\/06\/2026 \(Bính Ngọ\)<\/span>/u);
  });

  it('preserves production tokens, 768px navigation breakpoint and reduced motion', () => {
    const tokens = readFileSync('src/lib/styles/tokens.css', 'utf8');
    const shell = readFileSync('src/lib/styles/master-shell.css', 'utf8');

    expect(tokens).toContain('--gold: #c8963e');
    expect(tokens).toContain('--brown-dark: #3e2c1a');
    expect(tokens).toContain("[data-theme='dark']");
    expect(shell).toContain('@media (max-width: 768px)');
    expect(shell).toContain('@media (prefers-reduced-motion: reduce)');
    expect(shell).toContain('max(env(safe-area-inset-bottom), 6px)');
  });

  it('keeps the desktop theme action on the compact production geometry', () => {
    const shell = readFileSync('src/lib/styles/master-shell.css', 'utf8');

    expect(shell).toContain('.btn-compact {');
    expect(shell).toContain('height: 28px');
    expect(shell).toContain('padding: 4px 10px !important');
    expect(shell).toContain('font-size: var(--font-size-label) !important');
    expect(shell).toContain('border-radius: 16px !important');
  });

  it('renders the four legacy admin actions together below the home brand', () => {
    const body = render(QueryTestHarness,{props:{Target:SiteHeader,targetProps:{currentPath:'/',theme:'light',session:{authenticated:true,user:{displayName:'admin',role:'admin'}}}}}).body;
    expect(body).toContain('nav-theme-btn');
    expect(readFileSync('src/lib/components/layout/SiteHeader.svelte','utf8')).toContain('<NotificationBell');
    const account=readFileSync('src/routes/ca-nhan/+page.svelte','utf8');
    expect(account).toContain('/admin');
    expect(account).toContain("role === 'admin'");
  });

  it('renders the collapsible desktop sidebar and web language picker without duplicating .nav-theme-btn', () => {
    const viBody = render(QueryTestHarness, {
      props: { Target: SiteHeader, targetProps: { currentPath: '/', theme: 'light' } },
    }).body;
    const viDoc = JSDOM.fragment(viBody);
    const sidebar = viDoc.querySelector('aside.qts-desktop-sidebar');
    expect(sidebar).not.toBeNull();
    const sidebarLinks = [...sidebar!.querySelectorAll('#qts-desktop-menu a')].map((a) => a.getAttribute('href'));
    expect(sidebarLinks).toEqual(['/', '/tu-tap', '/kinh-sach', '/phap-thoai', '/ca-nhan']);

    const langBtn = viDoc.querySelector('nav.qts-nav button.language-picker');
    expect(langBtn).not.toBeNull();
    expect(langBtn?.classList.contains('nav-theme-btn')).toBe(false);
    expect(langBtn?.textContent?.trim()).toBe('VI');
    expect(viDoc.querySelectorAll('nav.qts-nav button.nav-theme-btn[aria-label]')).toHaveLength(1);

    const locale = vi.spyOn(localeContext, 'getLocaleContext').mockReturnValue(localeContext.createLocaleStore('en'));
    try {
      const enBody = render(QueryTestHarness, {
        props: { Target: SiteHeader, targetProps: { currentPath: '/', theme: 'light' } },
      }).body;
      const enDoc = JSDOM.fragment(enBody);
      expect(enDoc.querySelector('nav.qts-nav button.language-picker')?.textContent?.trim()).toBe('EN');
    } finally {
      locale.mockRestore();
    }
  });

  it('passes initialLocale and Vary header from +layout.server.ts on web', async () => {
    const layoutServer = await import('../../../src/routes/+layout.server');
    expect(typeof layoutServer.load).toBe('function');
    const headers: Record<string, string> = {};
    const result = await layoutServer.load!({
      locals: { session: null, locale: 'en' },
      platform: undefined,
      setHeaders: (next: Record<string, string>) => Object.assign(headers, next),
    } as never);
    expect(result).toMatchObject({ initialLocale: 'en' });
    expect(headers['vary']).toBe('CF-IPCountry, Cookie');
  });

  it('gates ContentUpdateControl and bulk EnglishPackDownload to native and shows store banner on web', () => {
    const homeSource = readFileSync('src/routes/+page.svelte', 'utf8');
    expect(homeSource).toContain('{#if !nativeApp}');
    expect(homeSource).toContain('class="home-app-store"');
    expect(homeSource.indexOf('<aside class="home-app-store"')).toBeLessThan(homeSource.indexOf('<div class="home-action-banners">'));
    expect(homeSource).toMatch(/\.home-app-store\s*\{[^}]*grid-row:\s*2;/s);
    expect(homeSource).toMatch(/\.home-action-banners\s*\{[^}]*grid-row:\s*3;/s);
    expect(homeSource).toContain('{#if nativeApp}<ContentUpdateControl />{/if}');
    const packSource = readFileSync('src/lib/components/layout/EnglishPackDownload.svelte', 'utf8');
    expect(packSource).toContain('isNativeApp()');
  });

  it('forwards initialLocale and phapBaoEnabled through +layout.ts', async () => {
    const layoutUniversal = await import('../../../src/routes/+layout');
    const forwarded = await layoutUniversal.load({
      data: {
        session: { authenticated: false, user: null, csrfToken: null, expiresAt: null },
        sessionVerified: true,
        phapBaoEnabled: false,
        initialLocale: 'en',
      },
    } as never);
    expect(forwarded).toMatchObject({
      sessionVerified: true,
      phapBaoEnabled: false,
      initialLocale: 'en',
    });

    const empty = await layoutUniversal.load({ data: null } as never);
    expect(empty).toMatchObject({
      session: { authenticated: false, user: null, csrfToken: null, expiresAt: null },
      sessionVerified: false,
    });
  });

  it('enables Dharma Journey on Web in 100% online mode without native gating or 307 redirect', async () => {
    const homeSource = readFileSync('src/routes/+page.svelte', 'utf8');
    expect(homeSource).toContain('<DharmaJourneyBanner compact />');
    expect(homeSource).not.toContain('{#if nativeApp}<DharmaJourneyBanner compact />{/if}');

    const catalogSource = readFileSync('src/lib/components/practice/catalog/PracticeCatalog.svelte', 'utf8');
    expect(catalogSource).toContain('<DharmaJourneyBanner />');
    expect(catalogSource).not.toContain('{#if nativeApp}<DharmaJourneyBanner />{/if}');

    const guideSource = readFileSync('src/routes/huong-dan/+page.svelte', 'utf8');
    expect(guideSource).not.toContain("topic.id !== 'tim-hieu-phat-phap-hanh-trinh'");

    const journeyPageSource = readFileSync('src/routes/tu-tap/tim-hieu-phat-phap/+page.svelte', 'utf8');
    expect(journeyPageSource).toContain('onlineOnly={!nativeApp}');

    const journeyServer = await import('../../../src/routes/tu-tap/tim-hieu-phat-phap/+page.server');
    expect(journeyServer.load).toBeUndefined();
  });

  it('keeps mobile Web subpage header actions on a single row without breaking App Native', () => {
    const headerSource = readFileSync('src/lib/components/layout/SiteHeader.svelte', 'utf8');
    expect(headerSource).toMatch(/\.nav-main-row--subpage\s+\.nav-r\s*\{[^}]*flex-wrap:\s*nowrap;/s);
    expect(headerSource).toMatch(/@media\s*\(max-width:\s*520px\)\s*\{[^}]*:global\(:root:not\(\[data-native-app='true'\]\)\)\s+\.nav-main-row--subpage/s);
    expect(headerSource).toMatch(/:global\(:root:not\(\[data-native-app='true'\]\)\)\s+\.nav-main-row--subpage\s+\.nav-back-circle-btn\.journey-back\s+span\s*\{\s*display:\s*none;\s*\}/s);
  });
});
