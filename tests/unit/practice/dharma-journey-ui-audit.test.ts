import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(resolve(file), 'utf8');

describe('Dharma Journey UI/UX audit fixes', () => {
  it('uses theme-adaptive --card surface on completion screen instead of fixed light --practice-coin-glint', () => {
    const css = read('src/lib/styles/dharma-journey.css');
    const completionBlock = css.slice(
      css.indexOf('.journey-completion-screen,\n.journey-completion-banner'),
      css.indexOf('.journey-completion-screen {'),
    );
    expect(completionBlock).toContain('var(--card) 0%');
    expect(completionBlock).not.toContain('var(--practice-coin-glint) 86%');
  });

  it('truncates long compact audio bar labels cleanly without overflowing narrow viewports', () => {
    const css = read('src/lib/styles/dharma-journey.css');
    expect(css).toMatch(/\.journey-audio-label\s*\{[^}]*overflow:\s*hidden/u);
    expect(css).toMatch(/\.journey-audio-label\s*>\s*span:last-child\s*\{[^}]*text-overflow:\s*ellipsis/u);
  });

  it('uses --app-safe-top, 42dvh artwork fallback, and readable gold2->gold primary button in DharmaJourneyIntroModal', () => {
    const modal = read('src/lib/components/practice/dharma-journey/DharmaJourneyIntroModal.svelte');
    expect(modal).toContain('var(--app-safe-top, env(safe-area-inset-top, 0px))');
    expect(modal).toContain('min(100%, 20.5rem, 42dvh)');
    expect(modal).toContain('linear-gradient(145deg, var(--gold2) 0%, var(--gold) 100%)');
    expect(modal).not.toContain('linear-gradient(145deg, var(--gold) 0%, var(--brown) 100%)');
  });

  it('resumes at access.resumeId when continuing from welcome, wraps errors in .journey-pack-error, and types all buttons', () => {
    const reader = read('src/lib/components/practice/dharma-journey/JourneyReader.svelte');
    expect(reader).toContain('progress?.started && access?.resumeId ? access.resumeId : firstScene');
    expect(reader).toMatch(/\{#if onlineError\}[\s\S]*?<section class="journey-pack-error" role="alert">[\s\S]*?copy\.packReadSavedBtn/u);
    expect(reader).not.toContain('JourneyTocPackBar');
    expect(reader).not.toMatch(/<button(?![^>]*\btype=)/u);
  });

  it('marks JourneyAudioBar playback error notice as role="alert"', () => {
    const audioBar = read('src/lib/components/practice/dharma-journey/JourneyAudioBar.svelte');
    expect(audioBar).toMatch(/\{:else if snap\.status === 'error'\}\s*<div class="journey-audio-notice journey-audio-notice--error" role="alert">/u);
  });
});
