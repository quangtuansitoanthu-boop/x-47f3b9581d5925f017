<script lang="ts">
  import { browser } from '$app/environment';
  import { goto } from '$app/navigation';
  import { modalDialog } from '$lib/browser/modal-dialog';
  import { nativeSystemBarsSurface } from '$lib/browser/native-system-bars';
  import { isNativeApp } from '$lib/browser/native-platform';
  import { getBrowserStorage } from '$lib/browser/storage-contract';
  import {
    hasVisitedDharmaJourney,
    markDharmaJourneyVisited,
    shouldPresentDharmaJourneyIntro,
  } from '$lib/browser/dharma-journey-intro';
  import { dharmaJourneyUi } from '$lib/i18n/dharma-journey';
  import { getLocaleContext } from '$lib/stores/locale.svelte';

  interface Props {
    startupReady?: boolean;
    home?: boolean;
    blocked?: boolean;
  }

  let { startupReady = false, home = false, blocked = false }: Props = $props();

  const locale = getLocaleContext();
  const copy = $derived(dharmaJourneyUi[locale.current]);
  const slides = $derived(copy.introSlides);

  let dismissedInSession = $state(false);
  let visited = $state(false);
  let slideIndex = $state(0);
  let touchStartX = 0;
  let touchStartY = 0;

  $effect(() => {
    if (!browser) return;
    visited = hasVisitedDharmaJourney(getBrowserStorage());
  });

  const open = $derived.by(() => {
    if (!browser) return false;
    const isWebdriver = typeof navigator !== 'undefined' && navigator.webdriver === true;
    const allowInWebdriver =
      typeof window !== 'undefined' &&
      (window as Window & { __TUTAM_ALLOW_DHARMA_INTRO__?: boolean }).__TUTAM_ALLOW_DHARMA_INTRO__ === true;
    const appDialogOpen = Boolean(document.querySelector('dialog[open]:not([data-dharma-journey-intro])'));
    return shouldPresentDharmaJourneyIntro({
      isNative: isNativeApp(),
      isWebdriver,
      allowInWebdriver,
      startupReady,
      home,
      blockedByUpdateOrNotification: blocked,
      appDialogOpen,
      dismissedInSession,
      visited,
    });
  });

  const currentSlide = $derived(slides[slideIndex] ?? slides[0]);
  const isFirst = $derived(slideIndex <= 0);
  const isLast = $derived(slideIndex >= slides.length - 1);

  function dismissForSession(): void {
    dismissedInSession = true;
  }

  function handleCancel(event: Event): void {
    event.preventDefault();
    if (slideIndex > 0) {
      slideIndex -= 1;
      return;
    }
    dismissForSession();
  }

  function prevSlide(): void {
    if (slideIndex > 0) slideIndex -= 1;
  }

  function nextSlide(): void {
    if (slideIndex < slides.length - 1) slideIndex += 1;
  }

  async function exploreNow(): Promise<void> {
    markDharmaJourneyVisited(getBrowserStorage());
    visited = true;
    dismissedInSession = true;
    await goto('/tu-tap/tim-hieu-phat-phap');
  }

  function onTouchStart(event: TouchEvent): void {
    const touch = event.touches[0];
    if (!touch) return;
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
  }

  function onTouchEnd(event: TouchEvent): void {
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartX;
    const dy = touch.clientY - touchStartY;
    if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    if (dx < 0 && slideIndex < slides.length - 1) slideIndex += 1;
    else if (dx > 0 && slideIndex > 0) slideIndex -= 1;
  }
</script>

{#if open && currentSlide}
  <dialog
    class="dharma-intro-fullscreen"
    data-dharma-journey-intro
    aria-label={copy.introDialogLabel}
    use:modalDialog
    use:nativeSystemBarsSurface
    oncancel={handleCancel}
    ontouchstart={onTouchStart}
    ontouchend={onTouchEnd}
  >
    <div class="dharma-intro-shell">
      <header class="dharma-intro-header">
        <span class="dharma-intro-kicker">{copy.introKicker}</span>
        <button
          type="button"
          class="dharma-intro-close"
          aria-label={copy.introClose}
          onclick={dismissForSession}
        >
          ×
        </button>
      </header>

      <main class="dharma-intro-stage">
        <figure class="dharma-intro-art">
          <img
            src={currentSlide.image}
            alt={currentSlide.imageAlt}
            width="576"
            height="576"
            loading="eager"
            decoding="async"
          />
        </figure>

        <div class="dharma-intro-copy">
          <span class="dharma-intro-badge">{currentSlide.badge}</span>
          <h2>{currentSlide.title}</h2>
          <p>{currentSlide.body}</p>
        </div>
      </main>

      <footer class="dharma-intro-footer">
        <div class="dharma-intro-dots" role="tablist" aria-label={copy.introDialogLabel}>
          {#each slides as slide, index (slide.badge)}
            <button
              type="button"
              role="tab"
              class="dharma-intro-dot"
              class:active={index === slideIndex}
              aria-selected={index === slideIndex}
              aria-label={slide.badge}
              onclick={() => { slideIndex = index; }}
            ></button>
          {/each}
        </div>

        <div class="dharma-intro-actions">
          {#if isFirst}
            <button type="button" class="dharma-intro-btn secondary" onclick={dismissForSession}>
              {copy.introLater}
            </button>
          {:else}
            <button type="button" class="dharma-intro-btn secondary" onclick={prevSlide}>
              {copy.introBack}
            </button>
          {/if}

          {#if isLast}
            <button type="button" class="dharma-intro-btn primary" data-modal-focus onclick={() => void exploreNow()}>
              {copy.introStart}
            </button>
          {:else}
            <button type="button" class="dharma-intro-btn primary" data-modal-focus onclick={nextSlide}>
              {copy.introNext}
            </button>
          {/if}
        </div>
      </footer>
    </div>
  </dialog>
{/if}

<style>
  .dharma-intro-fullscreen {
    position: fixed;
    inset: 0;
    margin: 0;
    padding: 0;
    border: 0;
    width: 100vw;
    max-width: 100vw;
    height: 100vh;
    height: 100dvh;
    max-height: 100vh;
    max-height: 100dvh;
    background-color: var(--bg);
    background-image: linear-gradient(165deg, var(--bg) 0%, var(--gold-light) 55%, var(--bg2) 100%);
    color: var(--text);
    font-family: var(--font-app);
    overflow: hidden;
  }

  .dharma-intro-fullscreen::backdrop {
    background: var(--bg);
  }

  .dharma-intro-shell {
    box-sizing: border-box;
    display: grid;
    grid-template-rows: auto 1fr auto;
    width: 100%;
    height: 100%;
    max-width: 34rem;
    margin: 0 auto;
    padding-top: calc(var(--app-safe-top, env(safe-area-inset-top, 0px)) + var(--space-page));
    padding-right: calc(env(safe-area-inset-right, 0px) + var(--space-page));
    padding-bottom: calc(env(safe-area-inset-bottom, 0px) + var(--space-page));
    padding-left: calc(env(safe-area-inset-left, 0px) + var(--space-page));
    gap: calc(var(--space-page) * 0.85);
    overflow-y: auto;
  }

  .dharma-intro-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .dharma-intro-kicker {
    font-size: var(--font-size-label);
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--brown);
  }

  .dharma-intro-close {
    display: inline-grid;
    place-items: center;
    min-width: var(--touch-target-size);
    min-height: var(--touch-target-size);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--card) 85%, transparent);
    color: var(--text);
    font-size: 1.5rem;
    line-height: 1;
    cursor: pointer;
  }

  .dharma-intro-stage {
    display: grid;
    align-content: center;
    justify-items: center;
    gap: calc(var(--space-page) * 1.1);
    min-height: 0;
  }

  .dharma-intro-art {
    margin: 0;
    width: min(100%, 20.5rem, 42vh);
    width: min(100%, 20.5rem, 42dvh);
    aspect-ratio: 1 / 1;
    border-radius: var(--radius-feature);
    overflow: hidden;
    border: 1.5px solid color-mix(in srgb, var(--gold) 52%, var(--border));
    box-shadow: var(--shadow-lg);
    background: var(--card);
  }

  .dharma-intro-art img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .dharma-intro-copy {
    display: grid;
    justify-items: center;
    gap: 0.65rem;
    text-align: center;
    max-width: 28rem;
  }

  .dharma-intro-badge {
    display: inline-flex;
    align-items: center;
    padding: 0.3em 0.9em;
    border-radius: var(--radius-pill);
    border: 1px solid color-mix(in srgb, var(--gold) 45%, var(--border));
    background: color-mix(in srgb, var(--card) 88%, transparent);
    color: var(--brown);
    font-size: var(--font-size-label);
    font-weight: 700;
  }

  .dharma-intro-copy h2 {
    margin: 0;
    font-size: clamp(1.3rem, 5.2vw, 1.68rem);
    font-weight: 800;
    line-height: 1.3;
    color: var(--text);
  }

  .dharma-intro-copy p {
    margin: 0;
    font-size: var(--font-size-body);
    line-height: 1.65;
    color: var(--text2);
  }

  .dharma-intro-footer {
    display: grid;
    gap: 1rem;
  }

  .dharma-intro-dots {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 6px;
  }

  .dharma-intro-dot {
    position: relative;
    min-width: var(--touch-target-size);
    min-height: var(--touch-target-size);
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .dharma-intro-dot::after {
    content: '';
    width: 9px;
    height: 9px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--brown) 28%, transparent);
    transition: width 180ms var(--ease-standard), background-color 180ms var(--ease-standard);
  }

  .dharma-intro-dot.active::after {
    width: 26px;
    background: var(--gold);
  }

  .dharma-intro-actions {
    display: grid;
    grid-template-columns: 1fr 1.35fr;
    gap: 12px;
  }

  .dharma-intro-btn {
    min-height: 48px;
    min-width: var(--touch-target-size);
    padding: 0.7rem 1.1rem;
    border-radius: var(--radius-control);
    font-family: var(--font-app);
    font-size: var(--font-size-body);
    font-weight: 700;
    cursor: pointer;
  }

  .dharma-intro-btn.secondary {
    border: 1px solid var(--border);
    background: var(--card);
    color: var(--text);
  }

  .dharma-intro-btn.primary {
    border: 1px solid var(--gold);
    background: linear-gradient(145deg, var(--gold2) 0%, var(--gold) 100%);
    color: var(--on-gold);
    box-shadow: var(--shadow-sm);
  }
</style>
