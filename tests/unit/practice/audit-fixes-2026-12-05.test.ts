import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

const platformMock = vi.hoisted(() => ({
  native: true,
  platform: 'ios' as 'web' | 'android' | 'ios',
  available: true,
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isPluginAvailable: (name: string) => name === 'DharmaAudio' && platformMock.available,
  },
  registerPlugin: () => ({}),
}));

vi.mock('$lib/browser/native-platform', () => ({
  isNativeApp: () => platformMock.native,
  nativePlatform: () => platformMock.platform,
}));

describe('audit fixes 2026-12-05', () => {
  afterEach(() => {
    platformMock.native = true;
    platformMock.platform = 'ios';
    platformMock.available = true;
  });

  it('preserves whitespace before the admin paste badge in chep-kinh session bar while keeping referenceCounter contract', () => {
    const source = readFileSync('src/routes/tu-tap/chep-kinh/+page.svelte', 'utf8');
    expect(source).toContain("{#if canPaste}{' · '}<span class=\"session-admin-badge\">");
    expect(source).toContain("'Phẩm {0}/{1}'");
  });

  it('keeps :focus-visible outlines visible on native and touch devices in global.css', () => {
    const css = readFileSync('src/lib/styles/global.css', 'utf8');
    const focusRuleIdx = css.indexOf('/* Trên app native và thiết bị cảm ứng');
    const nextSectionIdx = css.indexOf('/* Tiêu đề/hộp thoại nhận focus lập trình', focusRuleIdx);
    const block = css.slice(focusRuleIdx, nextSectionIdx);
    expect(block).not.toMatch(/:root\[data-native-app='true'\]\s*:is\(button,\s*a,\s*\[role="button"\],\s*summary\)\s*,\s*\r?\n\s*:root\[data-native-app='true'\][^\{]*\{[^}]*outline:\s*none\s*!important/u);
    expect(block).not.toMatch(/@media\s*\(hover:\s*none\)\s*and\s*\(pointer:\s*coarse\)\s*\{\s*:is\(button,\s*a,\s*\[role="button"\],\s*summary\)\s*,\s*\r?\n[^\{]*\{[^}]*outline:\s*none\s*!important/u);
    expect(block).toContain(':focus:not(:focus-visible)');
    expect(block).toContain(':active:not(:focus-visible)');
  });

  it('declares density and fontScale in AndroidManifest.xml configChanges for StartupActivity and MainActivity', () => {
    const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
    const matches = manifest.match(/android:configChanges="[^"]+"/g) ?? [];
    expect(matches.length).toBeGreaterThanOrEqual(2);
    for (const attr of matches) {
      expect(attr).toContain('density');
      expect(attr).toContain('fontScale');
    }
  });

  it('enables native practice sounds on both Android and iOS and registers practiceSound in DharmaAudioPlugin.swift', async () => {
    const { hasNativePracticeSounds } = await import('$lib/browser/practice-sound-native');
    platformMock.platform = 'android';
    expect(hasNativePracticeSounds()).toBe(true);
    platformMock.platform = 'ios';
    expect(hasNativePracticeSounds()).toBe(true);
    platformMock.platform = 'web';
    platformMock.native = false;
    expect(hasNativePracticeSounds()).toBe(false);

    const swift = readFileSync('ios/App/App/DharmaAudioPlugin.swift', 'utf8');
    expect(swift).toContain('"practiceSound"');
    expect(swift).toContain('@objc public func practiceSound(_ call: CAPPluginCall)');
  });

  it('allows the homepage DharmaJourneyBanner compact title to wrap cleanly on 320dp narrow screens', () => {
    const css = readFileSync('src/lib/styles/home-action-banner.css', 'utf8');
    expect(css).toMatch(/\.pbb-compact--journey\s+\.pbb-compact-title\s*\{[^}]*white-space:\s*normal/u);
    expect(css).toMatch(/\.pbb-compact--journey\s+\.pbb-compact-title\s*\{[^}]*overflow:\s*visible/u);
  });

  it('uses CSS tokens instead of hardcoded gold hex values on .reader-resume-btn in ReaderBoundary.svelte', () => {
    const src = readFileSync('src/lib/components/library/ReaderBoundary.svelte', 'utf8');
    const idx = src.indexOf('.reader-modal .reader-resume-btn{');
    const block = src.slice(idx, idx + 450);
    expect(block).not.toMatch(/#e6b868|#d4a043|#b88326|#ecc47a|#dca94c|#c48e2e|#24180c/i);
    expect(block).toContain('var(--gold2)');
    expect(block).toContain('var(--gold)');
    expect(block).toContain('var(--on-gold)');
  });

  it('detects touch keyboard viewport shrink whenever navigator.maxTouchPoints > 0 in chep-kinh', () => {
    const src = readFileSync('src/routes/tu-tap/chep-kinh/+page.svelte', 'utf8');
    expect(src).toContain('const touchKeyboard = coarsePointer.matches || navigator.maxTouchPoints > 0;');
  });
});
