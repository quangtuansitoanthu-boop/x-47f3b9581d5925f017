import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (relativePath: string) => readFileSync(resolve(relativePath), 'utf8');

describe('Homepage DharmaJourneyBanner synchronization', () => {
  it('renders DharmaJourneyBanner in compact mode on the homepage while keeping default mode for PracticeCatalog', () => {
    const homePage = read('src/routes/+page.svelte');
    const practiceCatalog = read('src/lib/components/practice/catalog/PracticeCatalog.svelte');

    expect(homePage).toContain('<DharmaJourneyBanner compact />');
    expect(practiceCatalog).toContain('<DharmaJourneyBanner />');

    const greetingIdx = homePage.indexOf('<HomeGreetingHeader />');
    const journeyIdx = homePage.indexOf('<DharmaJourneyBanner compact />');
    const phapBaoIdx = homePage.indexOf('<PhapBaoBanner compact />');
    const veganIdx = homePage.indexOf('pbb-compact--vegan');
    const refugeIdx = homePage.indexOf('<RefugeReleaseBanner />');

    expect(greetingIdx).toBeGreaterThan(-1);
    expect(journeyIdx).toBeGreaterThan(greetingIdx);
    expect(phapBaoIdx).toBeGreaterThan(journeyIdx);
    expect(veganIdx).toBeGreaterThan(phapBaoIdx);
    expect(refugeIdx).toBeGreaterThan(veganIdx);
  });

  it('supports compact mode in DharmaJourneyBanner with the shared pbb-compact structure', () => {
    const banner = read('src/lib/components/practice/DharmaJourneyBanner.svelte');

    expect(banner).toMatch(/let\s*\{\s*compact\s*=\s*false\s*\}/u);
    expect(banner).toContain('class="pbb-compact pbb-compact--journey"');
    expect(banner).toContain('<span class="pbb-compact-icon" aria-hidden="true"><BookOpen size={22} /></span>');
    expect(banner).toContain('<span class="pbb-compact-title">{copy.dharmaJourney}</span>');
    expect(banner).toContain('<span class="pbb-compact-arrow" aria-hidden="true">→</span>');
  });

  it('styles pbb-compact--journey with existing tokens, 12px banner stack spacing, and 3D crystal bevels', () => {
    const css = read('src/lib/styles/home-action-banner.css');

    expect(css).toContain('.pbb-compact--journey');
    expect(css).toContain('margin-block-start: calc(var(--notice-padding) - var(--home-section-gap));');
    expect(css).toContain('var(--practice-coin-gold)');
    expect(css).toContain('var(--practice-coin-amber)');
    expect(css).toContain('color: var(--on-gold);');
    expect(css).toContain('inset 0 1.5px 0');
    expect(css).toContain('inset 0 -3.5px 0');
  });

  it('upgrades non-compact DharmaJourneyBanner, Dharma Journey reader, and RemoteScriptureDownloadDialog to 3D crystal style', () => {
    const banner = read('src/lib/components/practice/DharmaJourneyBanner.svelte');
    expect(banner).toContain('class="journey-arrow"');
    expect(banner).toContain('inset 0 1.5px 0');
    expect(banner).toContain('inset 0 -3.5px 0');
    expect(banner).toContain('.journey-banner::before');

    const sceneReading = read('src/lib/components/practice/dharma-journey/JourneySceneReading.svelte');
    expect(sceneReading).toContain('class="journey-term"');
    expect(sceneReading).toContain('class="journey-example"');

    const journeyCss = read('src/lib/styles/dharma-journey.css');
    expect(journeyCss).toContain('3D Pha lê');
    expect(journeyCss).toContain('.journey-term');
    expect(journeyCss).toContain('.journey-example');
    expect(journeyCss).toContain('inset 0 1.5px 0');
    expect(journeyCss).toContain('inset 0 -3.5px 0');
    expect(journeyCss).toContain('prefers-reduced-motion: reduce');

    const downloadDialog = read('src/lib/components/practice/dialog/RemoteScriptureDownloadDialog.svelte');
    expect(downloadDialog).toContain('3D Pha lê');
    expect(downloadDialog).toContain('inset 0 1.5px 0');
    expect(downloadDialog).toContain('inset 0 -3.5px 0');
    expect(downloadDialog).toContain('max-width:calc(var(--dialog-compact-width) - var(--space-page))');
    expect(downloadDialog).toContain('min-height:var(--touch-target-size)');
  });

  it('keeps DharmaJourneyBanner sparkling animations active across devices while respecting prefers-reduced-motion', () => {
    const css = read('src/lib/styles/home-action-banner.css');

    expect(css).toContain('journeySparkleSpin');
    expect(css).toContain('journeyCrystalSweep');
    expect(css).toContain('journeyGlitterTwinkle');
    expect(css).toContain('journeyGlitterDot');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).not.toContain(":root[data-low-end='true'] .journey-sparkle-wrap");
    expect(css).not.toContain(":root[data-low-end='true'] .pbb-compact--journey::after");
    expect(css).not.toContain(":root[data-low-end='true'] .journey-glitter-star");
    expect(css).not.toContain(":root[data-low-end='true'] .journey-glitter-dot");
  });
});
