import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { StorageLike } from '../../../src/lib/browser/storage-contract';
import {
  DHARMA_JOURNEY_VISITED_KEY,
  hasVisitedDharmaJourney,
  markDharmaJourneyVisited,
  shouldPresentDharmaJourneyIntro,
} from '../../../src/lib/browser/dharma-journey-intro';
import { dharmaJourneyUi } from '../../../src/lib/i18n/dharma-journey';

function memoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() { return map.size; },
    getItem: key => map.get(key) ?? null,
    key: index => [...map.keys()][index] ?? null,
    setItem: (key, value) => { map.set(key, value); },
  };
}

describe('Dharma Journey full-screen 3-page startup intro', () => {
  it('tracks visited state and recognizes existing Dharma Journey progress keys', () => {
    const fresh = memoryStorage();
    expect(hasVisitedDharmaJourney(fresh)).toBe(false);

    markDharmaJourneyVisited(fresh);
    expect(fresh.getItem(DHARMA_JOURNEY_VISITED_KEY)).toBe('1');
    expect(hasVisitedDharmaJourney(fresh)).toBe(true);

    const existingGuest = memoryStorage({ 'tt_dharma_journey_v1:started': '1' });
    expect(hasVisitedDharmaJourney(existingGuest)).toBe(true);

    const existingMember = memoryStorage({ 'user-42:tt_dharma_journey_v1:place': 'lam-ty-ni' });
    expect(hasVisitedDharmaJourney(existingMember)).toBe(true);
  });

  it('presents on native Home launch until visited, hides for current session on dismiss, and stays off on Web or when blocked', () => {
    const base = {
      isNative: true,
      isWebdriver: false,
      allowInWebdriver: false,
      startupReady: true,
      home: true,
      blockedByUpdateOrNotification: false,
      appDialogOpen: false,
      dismissedInSession: false,
      visited: false,
    };

    expect(shouldPresentDharmaJourneyIntro(base)).toBe(true);
    expect(shouldPresentDharmaJourneyIntro({ ...base, isNative: false })).toBe(false);
    expect(shouldPresentDharmaJourneyIntro({ ...base, visited: true })).toBe(false);
    expect(shouldPresentDharmaJourneyIntro({ ...base, dismissedInSession: true })).toBe(false);
    expect(shouldPresentDharmaJourneyIntro({ ...base, blockedByUpdateOrNotification: true })).toBe(false);
    expect(shouldPresentDharmaJourneyIntro({ ...base, appDialogOpen: true })).toBe(false);
    expect(shouldPresentDharmaJourneyIntro({ ...base, home: false })).toBe(false);
    expect(shouldPresentDharmaJourneyIntro({ ...base, startupReady: false })).toBe(false);
    expect(shouldPresentDharmaJourneyIntro({ ...base, isWebdriver: true, allowInWebdriver: false })).toBe(false);
    expect(shouldPresentDharmaJourneyIntro({ ...base, isWebdriver: true, allowInWebdriver: true })).toBe(true);
  });

  it('defines 3 intro slides in both VI and EN with existing bundled artwork and full-screen safe-area layout', () => {
    expect(dharmaJourneyUi.vi.introSlides).toHaveLength(3);
    expect(dharmaJourneyUi.en.introSlides).toHaveLength(3);
    for (const slide of dharmaJourneyUi.vi.introSlides) {
      expect(slide.title.trim().length).toBeGreaterThan(5);
      expect(slide.body.trim().length).toBeGreaterThan(20);
      expect(existsSync(resolve('static', slide.image.slice(1))), slide.image).toBe(true);
    }

    const modalSource = readFileSync(
      resolve('src/lib/components/practice/dharma-journey/DharmaJourneyIntroModal.svelte'),
      'utf8',
    );
    expect(modalSource).toContain('use:modalDialog');
    expect(modalSource).toContain('use:nativeSystemBarsSurface');
    expect(modalSource).toContain('100vh');
    expect(modalSource).toContain('100dvh');
    expect(modalSource).toContain('100vw');
    expect(modalSource).toContain('env(safe-area-inset-top');
    expect(modalSource).toContain('env(safe-area-inset-bottom');
    expect(modalSource).toContain('env(safe-area-inset-left');
    expect(modalSource).toContain('env(safe-area-inset-right');
    expect(modalSource).toContain("goto('/tu-tap/tim-hieu-phat-phap')");
  });
});
