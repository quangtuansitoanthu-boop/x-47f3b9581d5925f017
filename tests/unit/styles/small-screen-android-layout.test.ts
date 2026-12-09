import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');

describe('Small-screen Android layout & WebView textZoom safeguards', () => {
  it('clamps Android WebView textZoom to [85, 115] in MainActivity onCreate and onConfigurationChanged', () => {
    const java = read('android/app/src/main/java/vn/quangtu/tutam/MainActivity.java');
    expect(java).toContain('private void applyClampedTextZoom(WebView webView)');
    expect(java).toContain('Math.max(85, Math.min(115,');
    expect(java).toContain('webView.getSettings().setTextZoom(clampedZoom)');
    expect(java).toContain('applyClampedTextZoom(webView)');
    expect(java).toContain('public void onConfigurationChanged(');
  });

  it('prevents bottom nav label collisions and subpage header crowding at <= 380px', () => {
    const shell = read('src/lib/styles/master-shell.css');
    expect(shell).toMatch(/\.qts-bottom-nav__item\s*>\s*span:last-child\s*\{[^}]*text-overflow:\s*ellipsis/s);
    expect(shell).toMatch(/@media\s*\(max-width:\s*380px\)\s*\{[^}]*\.qts-bottom-nav__item\s*\{[^}]*font-size:\s*11px/s);

    const header = read('src/lib/components/layout/SiteHeader.svelte');
    expect(header).toMatch(/@media\s*\(max-width:\s*380px\)\s*\{[\s\S]*\.nav-main-row--subpage\s*\{[^}]*grid-template-columns:\s*auto\s+minmax\(0,\s*1fr\)\s+auto/s);
  });

  it('refines compact spacing and fluid sizing on homepage cards at <= 380px without breaking contracts', () => {
    const artCard = read('src/lib/components/home/BuddhistDailyArtCard.svelte');
    expect(artCard).toMatch(/@media\s*\(max-width:\s*380px\)\s*\{[\s\S]*\.art-huge-day\{[^}]*clamp\(54px,16\.5vw,68px\)/s);

    const reminders = read('src/lib/components/home/HomeDailyReminders.svelte');
    expect(reminders).toMatch(/@media\s*\(max-width:\s*380px\)\s*\{[\s\S]*\.thaptrai-top\s*\{[^}]*grid-template-columns:\s*76px\s+minmax\(0,\s*1fr\)/s);
    expect(reminders).toMatch(/@media\s*\(max-width:\s*380px\)\s*\{[\s\S]*\.thaptrai-lunar-pill__day\s*\{[^}]*clamp\(42px,\s*13\.5vw,\s*52px\)/s);

    const portals = read('src/lib/components/home/CorePracticePortals.svelte');
    expect(portals).toMatch(/@media\s*\(max-width:\s*380px\)\s*\{[\s\S]*\.portal-switcher button\{[^}]*font-size:var\(--font-size-label\)/s);

    const divination = read('src/lib/components/home/HomeDivinationLinks.svelte');
    expect(divination).toMatch(/@media\s*\(max-width:\s*380px\)\s*\{[\s\S]*\.divination-icon\s*\{[^}]*width:\s*44px/s);

    const dhammapada = read('src/lib/components/home/DailyDhammapadaCard.svelte');
    expect(dhammapada).toMatch(/\.tag-box\s*\{[^}]*flex-wrap:\s*wrap/s);
    expect(dhammapada).toMatch(/@media\s*\(max-width:\s*380px\)/);

    const updateCard = read('src/lib/components/home/ContentUpdateControl.svelte');
    expect(updateCard).toMatch(/@media\s*\(max-width:\s*380px\)\s*\{[\s\S]*\.content-update-icon\{[^}]*width:32px/s);
  });

  it('refines compact layouts across Library, Practice, Talks, and Personal tabs at <= 380px / <= 375px', () => {
    const libraryCss = read('src/lib/styles/library.css');
    expect(libraryCss).toMatch(/@media\s*\(max-width:\s*375px\)\s*\{[\s\S]*width:\s*74px;\s*height:\s*111px;/s);

    const kinhSach = read('src/routes/kinh-sach/+page.svelte');
    expect(kinhSach).toMatch(/@media\s*\(max-width:\s*375px\)\s*\{[\s\S]*\.library-options-toggle\{[^}]*padding:8px 10px/s);

    const practice = read('src/lib/components/practice/catalog/PracticeCatalog.svelte');
    expect(practice).toMatch(/@media\s*\(max-width:\s*380px\)\s*\{[\s\S]*\.tt-group-title\{[^}]*white-space:normal/s);

    const audioCatalog = read('src/lib/components/audio/AudioCatalog.svelte');
    expect(audioCatalog).toMatch(/@media\s*\(max-width:\s*380px\)\s*\{[\s\S]*\.pt-card-thumb\{[^}]*width:68px/s);

    const talksPage = read('src/routes/phap-thoai/+page.svelte');
    expect(talksPage).toMatch(/@media\s*\(max-width:\s*380px\)\s*\{[\s\S]*\.pt-chip-wrap\{[^}]*minmax\(68px,auto\)/s);

    const personal = read('src/routes/ca-nhan/+page.svelte');
    expect(personal).toMatch(/@media\s*\(max-width:\s*375px\)\s*\{[\s\S]*\.cn-big-tab-card\s*\{[^}]*padding:\s*13px 14px/s);
    expect(personal).toMatch(/@media\s*\(max-width:\s*340px\)\s*\{[\s\S]*\.cn-personal-shortcuts/s);
  });
});
